import { Router } from 'express';
import {
  createConversationController,
  deleteConversationController,
  getConversationController,
  listConversationsController,
  postChatController,
} from '../controllers/chat.controller';
import { requireAuth } from '../middleware/auth';
import { chatRateLimiter } from '../middleware/rateLimit';
import { validateBody, validateParams } from '../middleware/validate';
import { asyncHandler } from '../utils/asyncHandler';
import {
  chatRequestSchema,
  conversationIdParamSchema,
  createConversationSchema,
} from '../validators/chat.validator';

export const chatRouter = Router();
chatRouter.use(requireAuth);
chatRouter.post('/', chatRateLimiter, validateBody(chatRequestSchema), asyncHandler(postChatController));

export const conversationsRouter = Router();
conversationsRouter.use(requireAuth);
conversationsRouter.get('/', asyncHandler(listConversationsController));
conversationsRouter.post(
  '/',
  validateBody(createConversationSchema),
  asyncHandler(createConversationController)
);
conversationsRouter.get(
  '/:id',
  validateParams(conversationIdParamSchema),
  asyncHandler(getConversationController)
);
conversationsRouter.delete(
  '/:id',
  validateParams(conversationIdParamSchema),
  asyncHandler(deleteConversationController)
);
