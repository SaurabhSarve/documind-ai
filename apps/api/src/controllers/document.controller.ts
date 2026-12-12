import { Request, Response } from 'express';
import {
  ApiSuccessResponse,
  DocumentDto,
  DocumentVersionDto,
} from '@documind/shared';
import {
  createDocumentFromUpload,
  deleteUserDocument,
  getUserDocumentById,
  getUserDocumentContent,
  getUserDocumentVersions,
  listUserDocuments,
  uploadDocumentNewVersion,
} from '../services/document.service';
import { AppError } from '../utils/AppError';
import { ListDocumentsQuery } from '../validators/document.validator';

function extractUploadedFiles(req: Request): Express.Multer.File[] {
  if (req.file) {
    return [req.file];
  }
  if (Array.isArray(req.files)) {
    return req.files;
  }
  if (req.files && typeof req.files === 'object') {
    const collected: Express.Multer.File[] = [];
    for (const fieldFiles of Object.values(req.files)) {
      if (Array.isArray(fieldFiles)) {
        collected.push(...fieldFiles);
      }
    }
    return collected;
  }
  return [];
}

export async function uploadDocumentController(
  req: Request,
  res: Response<ApiSuccessResponse<{ documents: DocumentDto[]; document: DocumentDto }>>
): Promise<void> {
  const files = extractUploadedFiles(req);
  if (files.length === 0) {
    throw new AppError(400, 'INVALID_FILE', 'No PDF file was provided.');
  }

  const createdDocs: DocumentDto[] = [];
  for (const file of files) {
    const doc = await createDocumentFromUpload(req.user!.id, file);
    createdDocs.push(doc);
  }

  res.status(201).json({
    success: true,
    data: {
      document: createdDocs[0]!,
      documents: createdDocs,
    },
  });
}

export async function listDocumentsController(
  req: Request,
  res: Response<ApiSuccessResponse<{ documents: DocumentDto[] }>>
): Promise<void> {
  const query = req.query as unknown as ListDocumentsQuery;
  const documents = await listUserDocuments(req.user!.id, query);
  res.status(200).json({ success: true, data: { documents } });
}

function getParamId(req: Request): string {
  const raw = req.params.id;
  return Array.isArray(raw) ? (raw[0] ?? '') : (raw ?? '');
}

export async function getDocumentController(
  req: Request,
  res: Response<ApiSuccessResponse<{ document: DocumentDto }>>
): Promise<void> {
  const document = await getUserDocumentById(req.user!.id, getParamId(req));
  res.status(200).json({ success: true, data: { document } });
}

export async function deleteDocumentController(
  req: Request,
  res: Response<ApiSuccessResponse<{ deleted: boolean; documentId: string }>>
): Promise<void> {
  const documentId = getParamId(req);
  await deleteUserDocument(req.user!.id, documentId);
  res.status(200).json({
    success: true,
    data: { deleted: true, documentId },
  });
}

export async function uploadVersionController(
  req: Request,
  res: Response<ApiSuccessResponse<{ document: DocumentDto }>>
): Promise<void> {
  const files = extractUploadedFiles(req);
  if (files.length === 0) {
    throw new AppError(400, 'INVALID_FILE', 'No PDF file was provided for the new version.');
  }
  const document = await uploadDocumentNewVersion(req.user!.id, getParamId(req), files[0]!);
  res.status(201).json({ success: true, data: { document } });
}

export async function getVersionsController(
  req: Request,
  res: Response<ApiSuccessResponse<{ versions: DocumentVersionDto[] }>>
): Promise<void> {
  const versions = await getUserDocumentVersions(req.user!.id, getParamId(req));
  res.status(200).json({ success: true, data: { versions } });
}

export async function getDocumentContentController(req: Request, res: Response): Promise<void> {
  const { buffer, fileName, mimeType } = await getUserDocumentContent(
    req.user!.id,
    getParamId(req)
  );
  res.setHeader('Content-Type', mimeType);
  res.setHeader('Content-Disposition', `inline; filename="${fileName}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, no-store');
  res.status(200).send(buffer);
}
