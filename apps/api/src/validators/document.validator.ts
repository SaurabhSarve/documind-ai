import { z } from 'zod';

export const objectIdSchema = z
  .string()
  .regex(/^[0-9a-fA-F]{24}$/, 'Invalid identifier format.');

export const documentIdParamSchema = z.object({
  id: objectIdSchema,
});

export const listDocumentsQuerySchema = z.object({
  search: z.string().trim().max(200).optional(),
  status: z.enum(['pending', 'processing', 'ready', 'failed', 'deleting']).optional(),
});

export type ListDocumentsQuery = z.infer<typeof listDocumentsQuerySchema>;
