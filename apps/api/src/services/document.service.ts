import path from 'path';
import mongoose from 'mongoose';
import { v4 as uuidv4 } from 'uuid';
import { DocumentDto, DocumentVersionDto } from '@documind/shared';
import { validatePdfBuffer } from '../middleware/upload';
import { DocumentModel, IDocument, versionToDto } from '../models/Document';
import { AppError } from '../utils/AppError';
import { ListDocumentsQuery } from '../validators/document.validator';
import { getStorageProvider, sanitizeFileName } from './storage.service';

export interface IngestionProcessor {
  processVersion(params: {
    documentId: string;
    userId: string;
    versionId: string;
    fileName: string;
    buffer: Buffer;
    isVersionReplacement: boolean;
    previousVersionId?: string;
  }): Promise<void>;
}

let ingestionProcessor: IngestionProcessor | null = null;
let vectorDeleter: ((userId: string, documentId: string) => Promise<void>) | null = null;
let conversationDocCleanup: ((userId: string, documentId: string) => Promise<void>) | null = null;

export function registerIngestionProcessor(processor: IngestionProcessor): void {
  ingestionProcessor = processor;
}

export function registerDocumentCleanupHooks(hooks: {
  deleteVectors: (userId: string, documentId: string) => Promise<void>;
  cleanupConversations: (userId: string, documentId: string) => Promise<void>;
}): void {
  vectorDeleter = hooks.deleteVectors;
  conversationDocCleanup = hooks.cleanupConversations;
}

// Tracks background ingestion promises so tests/shutdown can await completion deterministically
const activeIngestionTasks = new Map<string, Promise<void>>();

export function getPendingIngestionTask(versionId: string): Promise<void> | undefined {
  return activeIngestionTasks.get(versionId);
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildStorageKey(userId: string, documentId: string, versionId: string, fileName: string): string {
  const safeName = sanitizeFileName(fileName);
  return path.posix.join(userId, documentId, `${versionId}_${safeName}`);
}

export async function createDocumentFromUpload(
  userId: string,
  file: Express.Multer.File
): Promise<DocumentDto> {
  validatePdfBuffer(file);

  const documentObjectId = new mongoose.Types.ObjectId();
  const documentId = documentObjectId.toString();
  const versionId = uuidv4();
  const originalName = path.basename(file.originalname).trim() || 'document.pdf';
  const storageKey = buildStorageKey(userId, documentId, versionId, originalName);

  const storage = getStorageProvider();
  const storageReference = await storage.save(storageKey, file.buffer);

  const doc = await DocumentModel.create({
    _id: documentObjectId,
    userId: new mongoose.Types.ObjectId(userId),
    fileName: originalName,
    fileSize: file.size,
    mimeType: 'application/pdf',
    storageReference,
    processingStatus: 'processing',
    activeVersionId: versionId,
    pageCount: 0,
    chunkCount: 0,
    versionHistory: [
      {
        versionId,
        versionNumber: 1,
        fileName: originalName,
        fileSize: file.size,
        mimeType: 'application/pdf',
        storageReference,
        pageCount: 0,
        chunkCount: 0,
        ocrPagesCount: 0,
        emptyPagesCount: 0,
        status: 'processing',
        uploadedAt: new Date(),
      },
    ],
  });

  if (ingestionProcessor) {
    const task = ingestionProcessor
      .processVersion({
        documentId,
        userId,
        versionId,
        fileName: originalName,
        buffer: file.buffer,
        isVersionReplacement: false,
      })
      .finally(() => {
        activeIngestionTasks.delete(versionId);
      });
    activeIngestionTasks.set(versionId, task);
  }

  return doc.toDto();
}

export async function listUserDocuments(
  userId: string,
  query: ListDocumentsQuery
): Promise<DocumentDto[]> {
  const filter: Record<string, unknown> = {
    userId: new mongoose.Types.ObjectId(userId),
    processingStatus: { $ne: 'deleting' },
  };

  if (query.status) {
    filter.processingStatus = query.status;
  }

  if (query.search) {
    filter.fileName = { $regex: escapeRegex(query.search), $options: 'i' };
  }

  const docs = await DocumentModel.find(filter).sort({ createdAt: -1 });
  return docs.map((d) => d.toDto());
}

export async function getOwnedDocumentOrThrow(
  userId: string,
  documentId: string
): Promise<IDocument> {
  const doc = await DocumentModel.findOne({
    _id: new mongoose.Types.ObjectId(documentId),
    userId: new mongoose.Types.ObjectId(userId),
  });
  if (!doc) {
    throw new AppError(404, 'NOT_FOUND', 'Document not found.');
  }
  return doc;
}

export async function getUserDocumentById(
  userId: string,
  documentId: string
): Promise<DocumentDto> {
  const doc = await getOwnedDocumentOrThrow(userId, documentId);
  return doc.toDto();
}

export async function getUserDocumentContent(
  userId: string,
  documentId: string
): Promise<{ buffer: Buffer; fileName: string; mimeType: string }> {
  const doc = await getOwnedDocumentOrThrow(userId, documentId);
  if (doc.processingStatus === 'deleting') {
    throw new AppError(404, 'NOT_FOUND', 'Document not found.');
  }
  const storage = getStorageProvider();
  const exists = await storage.exists(doc.storageReference);
  if (!exists) {
    throw new AppError(404, 'NOT_FOUND', 'Document file content not found in storage.');
  }
  const buffer = await storage.read(doc.storageReference);
  return {
    buffer,
    fileName: sanitizeFileName(doc.fileName),
    mimeType: doc.mimeType || 'application/pdf',
  };
}

export async function getUserDocumentVersions(
  userId: string,
  documentId: string
): Promise<DocumentVersionDto[]> {
  const doc = await getOwnedDocumentOrThrow(userId, documentId);
  return [...doc.versionHistory]
    .sort((a, b) => b.versionNumber - a.versionNumber)
    .map(versionToDto);
}

export async function uploadDocumentNewVersion(
  userId: string,
  documentId: string,
  file: Express.Multer.File
): Promise<DocumentDto> {
  validatePdfBuffer(file);
  const doc = await getOwnedDocumentOrThrow(userId, documentId);

  if (doc.processingStatus === 'deleting') {
    throw new AppError(409, 'CONFLICT', 'Document is currently being deleted.');
  }

  const hasProcessingVersion = doc.versionHistory.some((v) => v.status === 'processing');
  if (hasProcessingVersion) {
    throw new AppError(
      409,
      'CONFLICT',
      'Another version of this document is currently processing. Please wait for it to finish.'
    );
  }

  const newVersionId = uuidv4();
  const nextVersionNumber =
    doc.versionHistory.reduce((max, v) => Math.max(max, v.versionNumber), 0) + 1;
  const originalName = path.basename(file.originalname).trim() || doc.fileName;
  const storageKey = buildStorageKey(userId, documentId, newVersionId, originalName);

  const storage = getStorageProvider();
  const storageReference = await storage.save(storageKey, file.buffer);
  const previousVersionId = doc.activeVersionId;

  doc.versionHistory.push({
    versionId: newVersionId,
    versionNumber: nextVersionNumber,
    fileName: originalName,
    fileSize: file.size,
    mimeType: 'application/pdf',
    storageReference,
    pageCount: 0,
    chunkCount: 0,
    ocrPagesCount: 0,
    emptyPagesCount: 0,
    status: 'processing',
    uploadedAt: new Date(),
  });

  // Note: activeVersionId remains previousVersionId until new version indexing succeeds!
  await doc.save();

  if (ingestionProcessor) {
    const task = ingestionProcessor
      .processVersion({
        documentId,
        userId,
        versionId: newVersionId,
        fileName: originalName,
        buffer: file.buffer,
        isVersionReplacement: true,
        previousVersionId,
      })
      .finally(() => {
        activeIngestionTasks.delete(newVersionId);
      });
    activeIngestionTasks.set(newVersionId, task);
  }

  return doc.toDto();
}

export async function deleteUserDocument(userId: string, documentId: string): Promise<void> {
  const doc = await getOwnedDocumentOrThrow(userId, documentId);

  doc.processingStatus = 'deleting';
  await doc.save();

  if (vectorDeleter) {
    await vectorDeleter(userId, documentId);
  }

  const storage = getStorageProvider();
  for (const version of doc.versionHistory) {
    await storage.delete(version.storageReference);
  }
  await storage.deletePrefix(path.posix.join(userId, documentId));

  if (conversationDocCleanup) {
    await conversationDocCleanup(userId, documentId);
  }

  await DocumentModel.deleteOne({
    _id: doc._id,
    userId: new mongoose.Types.ObjectId(userId),
  });
}
