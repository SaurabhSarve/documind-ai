import mongoose, { Document, Model, Schema } from 'mongoose';
import {
  CitationDto,
  ConversationDto,
  ConversationSummaryDto,
  EvidenceStatus,
  MessageDto,
  MessageRole,
} from '@documind/shared';

export interface ICitation {
  chunkId: string;
  documentId: string;
  documentName: string;
  versionId: string;
  pageNumber: number;
  chunkIndex: number;
  excerpt: string;
}

export interface IMessage {
  _id: mongoose.Types.ObjectId;
  role: MessageRole;
  content: string;
  citations: ICitation[];
  evidenceStatus?: EvidenceStatus;
  createdAt: Date;
}

export interface IConversation extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  title: string;
  selectedDocumentIds: mongoose.Types.ObjectId[];
  messages: IMessage[];
  createdAt: Date;
  updatedAt: Date;
  toDto(): ConversationDto;
  toSummaryDto(): ConversationSummaryDto;
}

const citationSchema = new Schema<ICitation>(
  {
    chunkId: { type: String, required: true },
    documentId: { type: String, required: true },
    documentName: { type: String, required: true },
    versionId: { type: String, required: true },
    pageNumber: { type: Number, required: true },
    chunkIndex: { type: Number, required: true },
    excerpt: { type: String, required: true },
  },
  { _id: false }
);

const messageSchema = new Schema<IMessage>(
  {
    role: { type: String, enum: ['user', 'assistant'], required: true },
    content: { type: String, required: true },
    citations: { type: [citationSchema], default: [] },
    evidenceStatus: {
      type: String,
      enum: ['grounded', 'insufficient_evidence', 'error'],
    },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: true }
);

const conversationSchema = new Schema<IConversation>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 160,
    },
    selectedDocumentIds: {
      type: [{ type: Schema.Types.ObjectId, ref: 'Document' }],
      default: [],
    },
    messages: {
      type: [messageSchema],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

conversationSchema.index({ userId: 1, updatedAt: -1 });

export function messageToDto(msg: IMessage): MessageDto {
  return {
    id: msg._id.toString(),
    role: msg.role,
    content: msg.content,
    citations: msg.citations.map((c): CitationDto => ({
      chunkId: c.chunkId,
      documentId: c.documentId,
      documentName: c.documentName,
      versionId: c.versionId,
      pageNumber: c.pageNumber,
      chunkIndex: c.chunkIndex,
      excerpt: c.excerpt,
    })),
    ...(msg.evidenceStatus ? { evidenceStatus: msg.evidenceStatus } : {}),
    createdAt: msg.createdAt.toISOString(),
  };
}

conversationSchema.methods.toDto = function toDto(this: IConversation): ConversationDto {
  return {
    id: this._id.toString(),
    userId: this.userId.toString(),
    title: this.title,
    selectedDocumentIds: this.selectedDocumentIds.map((id) => id.toString()),
    messages: this.messages.map(messageToDto),
    createdAt: this.createdAt.toISOString(),
    updatedAt: this.updatedAt.toISOString(),
  };
};

conversationSchema.methods.toSummaryDto = function toSummaryDto(
  this: IConversation
): ConversationSummaryDto {
  const lastMsg = this.messages[this.messages.length - 1];
  return {
    id: this._id.toString(),
    title: this.title,
    selectedDocumentIds: this.selectedDocumentIds.map((id) => id.toString()),
    messageCount: this.messages.length,
    ...(lastMsg
      ? {
          lastMessagePreview:
            lastMsg.content.length > 90
              ? `${lastMsg.content.slice(0, 87).trim()}...`
              : lastMsg.content,
        }
      : {}),
    createdAt: this.createdAt.toISOString(),
    updatedAt: this.updatedAt.toISOString(),
  };
};

export const ConversationModel: Model<IConversation> =
  mongoose.models.Conversation ||
  mongoose.model<IConversation>('Conversation', conversationSchema);
