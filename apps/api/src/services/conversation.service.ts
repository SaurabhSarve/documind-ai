import mongoose from 'mongoose';
import {
  ChatResponseDto,
  ConversationDto,
  ConversationSummaryDto,
} from '@documind/shared';
import { ConversationModel, IConversation, messageToDto } from '../models/Conversation';
import { DocumentModel } from '../models/Document';
import { AppError } from '../utils/AppError';
import { ChatRequestInput, CreateConversationInput } from '../validators/chat.validator';
import { answerQuestionWithRag } from './rag.service';

function buildConversationTitle(question: string, customTitle?: string): string {
  if (customTitle && customTitle.trim().length > 0) {
    return customTitle.trim().slice(0, 140);
  }
  const normalized = question.replace(/\s+/g, ' ').trim();
  if (normalized.length <= 64) {
    return normalized;
  }
  return `${normalized.slice(0, 61).trim()}...`;
}

async function verifyOwnedDocumentIds(userId: string, docIds: string[]): Promise<string[]> {
  if (docIds.length === 0) {
    return [];
  }
  const uniqueIds = Array.from(new Set(docIds));
  const count = await DocumentModel.countDocuments({
    _id: { $in: uniqueIds.map((id) => new mongoose.Types.ObjectId(id)) },
    userId: new mongoose.Types.ObjectId(userId),
    processingStatus: { $ne: 'deleting' },
  });
  if (count !== uniqueIds.length) {
    throw new AppError(
      404,
      'NOT_FOUND',
      'One or more selected documents were not found or are not accessible.'
    );
  }
  return uniqueIds;
}

export async function createConversation(
  userId: string,
  input: CreateConversationInput
): Promise<ConversationDto> {
  const verifiedDocIds = input.documentIds
    ? await verifyOwnedDocumentIds(userId, input.documentIds)
    : [];

  const conv = await ConversationModel.create({
    userId: new mongoose.Types.ObjectId(userId),
    title: input.title?.trim() || 'New Conversation',
    selectedDocumentIds: verifiedDocIds.map((id) => new mongoose.Types.ObjectId(id)),
    messages: [],
  });

  return conv.toDto();
}

export async function listUserConversations(userId: string): Promise<ConversationSummaryDto[]> {
  const conversations = await ConversationModel.find({
    userId: new mongoose.Types.ObjectId(userId),
  }).sort({ updatedAt: -1 });

  return conversations.map((c) => c.toSummaryDto());
}

export async function getOwnedConversationOrThrow(
  userId: string,
  conversationId: string
): Promise<IConversation> {
  const conv = await ConversationModel.findOne({
    _id: new mongoose.Types.ObjectId(conversationId),
    userId: new mongoose.Types.ObjectId(userId),
  });
  if (!conv) {
    throw new AppError(404, 'NOT_FOUND', 'Conversation not found.');
  }
  return conv;
}

export async function getUserConversationById(
  userId: string,
  conversationId: string
): Promise<ConversationDto> {
  const conv = await getOwnedConversationOrThrow(userId, conversationId);
  return conv.toDto();
}

export async function deleteUserConversation(
  userId: string,
  conversationId: string
): Promise<void> {
  const result = await ConversationModel.deleteOne({
    _id: new mongoose.Types.ObjectId(conversationId),
    userId: new mongoose.Types.ObjectId(userId),
  });
  if (result.deletedCount === 0) {
    throw new AppError(404, 'NOT_FOUND', 'Conversation not found.');
  }
}

export async function removeDocumentFromUserConversations(
  userId: string,
  documentId: string
): Promise<void> {
  await ConversationModel.updateMany(
    { userId: new mongoose.Types.ObjectId(userId) },
    { $pull: { selectedDocumentIds: new mongoose.Types.ObjectId(documentId) } }
  );
}

export async function sendChatMessage(
  userId: string,
  input: ChatRequestInput
): Promise<ChatResponseDto> {
  let conversation: IConversation;
  let effectiveDocIds: string[];

  if (input.conversationId) {
    conversation = await getOwnedConversationOrThrow(userId, input.conversationId);
    if (input.documentIds !== undefined) {
      effectiveDocIds = await verifyOwnedDocumentIds(userId, input.documentIds);
      conversation.selectedDocumentIds = effectiveDocIds.map(
        (id) => new mongoose.Types.ObjectId(id)
      );
    } else {
      effectiveDocIds = conversation.selectedDocumentIds.map((id) => id.toString());
    }
  } else {
    effectiveDocIds = input.documentIds
      ? await verifyOwnedDocumentIds(userId, input.documentIds)
      : [];
    conversation = new ConversationModel({
      userId: new mongoose.Types.ObjectId(userId),
      title: buildConversationTitle(input.question, input.title),
      selectedDocumentIds: effectiveDocIds.map((id) => new mongoose.Types.ObjectId(id)),
      messages: [],
    });
  }

  const priorHistory = conversation.messages.map((m) => ({
    role: m.role,
    content: m.content,
  }));

  const ragResult = await answerQuestionWithRag({
    userId,
    question: input.question,
    documentIds: effectiveDocIds,
    conversationHistory: priorHistory,
  });

  if (conversation.messages.length === 0 && conversation.title === 'New Conversation') {
    conversation.title = buildConversationTitle(input.question, input.title);
  }

  const userMsgId = new mongoose.Types.ObjectId();
  const assistantMsgId = new mongoose.Types.ObjectId();
  const now = new Date();

  conversation.messages.push(
    {
      _id: userMsgId,
      role: 'user',
      content: input.question,
      citations: [],
      createdAt: now,
    },
    {
      _id: assistantMsgId,
      role: 'assistant',
      content: ragResult.answer,
      citations: ragResult.citations,
      evidenceStatus: ragResult.evidenceStatus,
      createdAt: new Date(now.getTime() + 1),
    }
  );

  await conversation.save();

  const savedUserMsg = conversation.messages[conversation.messages.length - 2]!;
  const savedAssistantMsg = conversation.messages[conversation.messages.length - 1]!;

  return {
    conversationId: conversation._id.toString(),
    conversationTitle: conversation.title,
    userMessage: messageToDto(savedUserMsg),
    assistantMessage: messageToDto(savedAssistantMsg),
    usedDocumentIds: ragResult.usedDocumentIds,
  };
}
