import { z } from 'zod';
import { objectIdSchema } from './document.validator';

export const chatRequestSchema = z.object({
  question: z
    .string()
    .trim()
    .min(1, 'Question cannot be empty.')
    .max(4000, 'Question must not exceed 4000 characters.'),
  conversationId: objectIdSchema.optional(),
  documentIds: z.array(objectIdSchema).max(50).optional(),
  title: z.string().trim().min(1).max(140).optional(),
});

export const createConversationSchema = z.object({
  title: z.string().trim().min(1).max(140).optional(),
  documentIds: z.array(objectIdSchema).max(50).optional(),
});

export const conversationIdParamSchema = z.object({
  id: objectIdSchema,
});

export type ChatRequestInput = z.infer<typeof chatRequestSchema>;
export type CreateConversationInput = z.infer<typeof createConversationSchema>;
