import { Request, Response } from 'express';
import {
  ApiSuccessResponse,
  ChatResponseDto,
  ConversationDto,
  ConversationSummaryDto,
} from '@documind/shared';
import {
  createConversation,
  deleteUserConversation,
  getUserConversationById,
  listUserConversations,
  sendChatMessage,
} from '../services/conversation.service';
import { ChatRequestInput, CreateConversationInput } from '../validators/chat.validator';

function getParamId(req: Request): string {
  const raw = req.params.id;
  return Array.isArray(raw) ? (raw[0] ?? '') : (raw ?? '');
}

export async function postChatController(
  req: Request,
  res: Response<ApiSuccessResponse<ChatResponseDto>>
): Promise<void> {
  const input = req.body as ChatRequestInput;
  const result = await sendChatMessage(req.user!.id, input);
  res.status(200).json({ success: true, data: result });
}

export async function createConversationController(
  req: Request,
  res: Response<ApiSuccessResponse<{ conversation: ConversationDto }>>
): Promise<void> {
  const input = req.body as CreateConversationInput;
  const conversation = await createConversation(req.user!.id, input);
  res.status(201).json({ success: true, data: { conversation } });
}

export async function listConversationsController(
  req: Request,
  res: Response<ApiSuccessResponse<{ conversations: ConversationSummaryDto[] }>>
): Promise<void> {
  const conversations = await listUserConversations(req.user!.id);
  res.status(200).json({ success: true, data: { conversations } });
}

export async function getConversationController(
  req: Request,
  res: Response<ApiSuccessResponse<{ conversation: ConversationDto }>>
): Promise<void> {
  const conversation = await getUserConversationById(req.user!.id, getParamId(req));
  res.status(200).json({ success: true, data: { conversation } });
}

export async function deleteConversationController(
  req: Request,
  res: Response<ApiSuccessResponse<{ deleted: boolean; conversationId: string }>>
): Promise<void> {
  const conversationId = getParamId(req);
  await deleteUserConversation(req.user!.id, conversationId);
  res.status(200).json({
    success: true,
    data: { deleted: true, conversationId },
  });
}
