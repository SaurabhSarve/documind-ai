import path from 'path';
import multer from 'multer';
import { env } from '../config/env';
import { AppError } from '../utils/AppError';

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'application/x-pdf',
  'application/octet-stream',
]);

export const pdfUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: env.MAX_UPLOAD_SIZE,
    files: 10,
  },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (ext !== '.pdf' && !ALLOWED_MIME_TYPES.has(file.mimetype)) {
      cb(new AppError(400, 'INVALID_FILE', 'Only PDF files (.pdf) are supported.'));
      return;
    }
    cb(null, true);
  },
});

export function validatePdfBuffer(file: Express.Multer.File): void {
  if (!file || !file.buffer || file.buffer.length === 0) {
    throw new AppError(400, 'INVALID_FILE', 'Uploaded file is empty.');
  }

  const ext = path.extname(file.originalname).toLowerCase();
  if (ext !== '.pdf') {
    throw new AppError(400, 'INVALID_FILE', 'File must have a .pdf extension.');
  }

  // Verify %PDF- magic bytes (allowing leading whitespace/BOM if any within first 16 bytes)
  const headerSlice = file.buffer.subarray(0, 16).toString('ascii');
  if (!headerSlice.includes('%PDF-')) {
    throw new AppError(
      400,
      'INVALID_FILE',
      'Invalid PDF file signature. The uploaded file does not appear to be a valid PDF.'
    );
  }
}
