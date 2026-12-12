import { Router } from 'express';
import {
  deleteDocumentController,
  getDocumentContentController,
  getDocumentController,
  getVersionsController,
  listDocumentsController,
  uploadDocumentController,
  uploadVersionController,
} from '../controllers/document.controller';
import { requireAuth } from '../middleware/auth';
import { pdfUpload } from '../middleware/upload';
import { validateParams, validateQuery } from '../middleware/validate';
import { asyncHandler } from '../utils/asyncHandler';
import {
  documentIdParamSchema,
  listDocumentsQuerySchema,
} from '../validators/document.validator';

const router = Router();

router.use(requireAuth);

router.post(
  '/upload',
  pdfUpload.fields([
    { name: 'file', maxCount: 1 },
    { name: 'files', maxCount: 10 },
  ]),
  asyncHandler(uploadDocumentController)
);

router.get('/', validateQuery(listDocumentsQuerySchema), asyncHandler(listDocumentsController));

router.get(
  '/:id',
  validateParams(documentIdParamSchema),
  asyncHandler(getDocumentController)
);

router.get(
  '/:id/content',
  validateParams(documentIdParamSchema),
  asyncHandler(getDocumentContentController)
);

router.delete(
  '/:id',
  validateParams(documentIdParamSchema),
  asyncHandler(deleteDocumentController)
);

router.post(
  '/:id/versions',
  validateParams(documentIdParamSchema),
  pdfUpload.fields([
    { name: 'file', maxCount: 1 },
    { name: 'files', maxCount: 1 },
  ]),
  asyncHandler(uploadVersionController)
);

router.get(
  '/:id/versions',
  validateParams(documentIdParamSchema),
  asyncHandler(getVersionsController)
);

export default router;
