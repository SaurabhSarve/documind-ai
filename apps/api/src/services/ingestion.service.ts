import mongoose from 'mongoose';
import { DocumentModel } from '../models/Document';
import { AppError } from '../utils/AppError';
import { chunkExtractedPages } from './chunking.service';
import {
  IngestionProcessor,
  registerDocumentCleanupHooks,
  registerIngestionProcessor,
} from './document.service';
import { getGeminiProvider } from './gemini.service';
import { extractPdfPages } from './pdf.service';
import { getVectorStore, VectorPointRecord } from './qdrant.service';
import { getStorageProvider } from './storage.service';

export class DocumentIngestionProcessor implements IngestionProcessor {
  async processVersion(params: {
    documentId: string;
    userId: string;
    versionId: string;
    fileName: string;
    buffer: Buffer;
    isVersionReplacement: boolean;
    previousVersionId?: string;
  }): Promise<void> {
    const vectorStore = getVectorStore();
    const gemini = getGeminiProvider();
    const storage = getStorageProvider();

    try {
      const extraction = await extractPdfPages(params.buffer);
      const chunks = chunkExtractedPages({
        userId: params.userId,
        documentId: params.documentId,
        versionId: params.versionId,
        documentName: params.fileName,
        pages: extraction.pages,
      });

      if (chunks.length === 0) {
        throw new AppError(
          422,
          'PROCESSING_ERROR',
          'No extractable text was found in this PDF. If this is a scanned PDF, ensure OCR is enabled.'
        );
      }

      const embeddings = await gemini.embedDocuments(
        chunks.map((chunk) => ({ text: chunk.text, title: params.fileName }))
      );

      const points: VectorPointRecord[] = chunks.map((chunk, idx) => ({
        id: chunk.chunkId,
        vector: embeddings[idx]!,
        payload: {
          userId: chunk.userId,
          documentId: chunk.documentId,
          versionId: chunk.versionId,
          documentName: chunk.documentName,
          pageNumber: chunk.pageNumber,
          chunkIndex: chunk.chunkIndex,
          text: chunk.text,
          contentHash: chunk.contentHash,
          isTableChunk: chunk.isTableChunk,
        },
      }));

      await vectorStore.upsertChunks(points);

      // Verify vectors are indexed before activating the version
      const indexedCount = await vectorStore.countByVersion(
        params.userId,
        params.documentId,
        params.versionId
      );
      if (indexedCount < points.length) {
        throw new AppError(
          503,
          'VECTOR_DB_ERROR',
          `Vector indexing verification failed: expected ${points.length} vectors, found ${indexedCount}.`
        );
      }

      const doc = await DocumentModel.findOne({
        _id: new mongoose.Types.ObjectId(params.documentId),
        userId: new mongoose.Types.ObjectId(params.userId),
      });

      if (!doc || doc.processingStatus === 'deleting') {
        await vectorStore.deleteByVersionId(params.userId, params.documentId, params.versionId);
        return;
      }

      let previousStorageRef: string | undefined;

      for (const version of doc.versionHistory) {
        if (version.versionId === params.versionId) {
          version.status = 'ready';
          version.pageCount = extraction.pageCount;
          version.chunkCount = chunks.length;
          version.ocrPagesCount = extraction.ocrPagesCount;
          version.emptyPagesCount = extraction.emptyPagesCount;
          version.errorMessage = undefined;
        } else if (
          params.isVersionReplacement &&
          params.previousVersionId &&
          version.versionId === params.previousVersionId
        ) {
          version.status = 'superseded';
          previousStorageRef = version.storageReference;
        }
      }

      if (params.isVersionReplacement) {
        const newVerEntry = doc.versionHistory.find((v) => v.versionId === params.versionId);
        if (newVerEntry) {
          doc.activeVersionId = params.versionId;
          doc.fileName = newVerEntry.fileName;
          doc.fileSize = newVerEntry.fileSize;
          doc.storageReference = newVerEntry.storageReference;
        }
      }

      doc.processingStatus = 'ready';
      doc.pageCount = extraction.pageCount;
      doc.chunkCount = chunks.length;
      doc.errorMessage = undefined;

      await doc.save();

      // Clean up superseded version vectors and stored binary after activation
      if (params.isVersionReplacement && params.previousVersionId) {
        try {
          await vectorStore.deleteByVersionId(
            params.userId,
            params.documentId,
            params.previousVersionId
          );
          if (previousStorageRef) {
            await storage.delete(previousStorageRef);
          }
        } catch (cleanupErr) {
          console.error('[DocuMind Versioning Cleanup Warning]', cleanupErr);
        }
      }
    } catch (err) {
      const errorMessage =
        err instanceof Error ? err.message : 'Document processing failed unexpectedly.';

      // Clean up any partial vectors written for this failed version
      try {
        await vectorStore.deleteByVersionId(params.userId, params.documentId, params.versionId);
      } catch {
        // Ignore cleanup failure when vector store itself is unavailable
      }

      const doc = await DocumentModel.findOne({
        _id: new mongoose.Types.ObjectId(params.documentId),
        userId: new mongoose.Types.ObjectId(params.userId),
      });

      if (doc) {
        const ver = doc.versionHistory.find((v) => v.versionId === params.versionId);
        if (ver) {
          ver.status = 'failed';
          ver.errorMessage = errorMessage;
          try {
            await storage.delete(ver.storageReference);
          } catch {
            // Best-effort storage cleanup for failed version
          }
        }

        if (!params.isVersionReplacement) {
          doc.processingStatus = 'failed';
          doc.errorMessage = errorMessage;
        }
        // When replacing a version fails, preserve existing activeVersionId & ready status!
        await doc.save();
      }
    }
  }
}

export async function deleteDocumentVectorsVerified(
  userId: string,
  documentId: string
): Promise<void> {
  const vectorStore = getVectorStore();
  await vectorStore.deleteByDocumentId(userId, documentId);
  const remaining = await vectorStore.countByDocument(userId, documentId);
  if (remaining > 0) {
    throw new AppError(
      503,
      'VECTOR_DB_ERROR',
      `Failed to verify vector deletion for document ${documentId} (${remaining} points remained).`
    );
  }
}

let pipelineInitialized = false;

export function initializeDocumentPipeline(cleanupConversationsFn?: (userId: string, documentId: string) => Promise<void>): void {
  if (!pipelineInitialized) {
    registerIngestionProcessor(new DocumentIngestionProcessor());
    pipelineInitialized = true;
  }
  registerDocumentCleanupHooks({
    deleteVectors: deleteDocumentVectorsVerified,
    cleanupConversations: cleanupConversationsFn ?? (async () => {}),
  });
}
