import mongoose, { Document, Model, Schema } from 'mongoose';
import {
  DocumentDto,
  DocumentVersionDto,
  ProcessingStatus,
  VersionStatus,
} from '@documind/shared';

export interface IDocumentVersion {
  versionId: string;
  versionNumber: number;
  fileName: string;
  fileSize: number;
  mimeType: string;
  storageReference: string;
  pageCount: number;
  chunkCount: number;
  ocrPagesCount: number;
  emptyPagesCount: number;
  status: VersionStatus;
  errorMessage?: string;
  uploadedAt: Date;
}

export interface IDocument extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  fileName: string;
  fileSize: number;
  mimeType: string;
  storageReference: string;
  processingStatus: ProcessingStatus;
  errorMessage?: string;
  activeVersionId: string;
  pageCount: number;
  chunkCount: number;
  versionHistory: IDocumentVersion[];
  createdAt: Date;
  updatedAt: Date;
  toDto(): DocumentDto;
}

const documentVersionSchema = new Schema<IDocumentVersion>(
  {
    versionId: { type: String, required: true },
    versionNumber: { type: Number, required: true },
    fileName: { type: String, required: true },
    fileSize: { type: Number, required: true },
    mimeType: { type: String, required: true },
    storageReference: { type: String, required: true },
    pageCount: { type: Number, default: 0 },
    chunkCount: { type: Number, default: 0 },
    ocrPagesCount: { type: Number, default: 0 },
    emptyPagesCount: { type: Number, default: 0 },
    status: {
      type: String,
      enum: ['processing', 'ready', 'superseded', 'failed'],
      default: 'processing',
    },
    errorMessage: { type: String },
    uploadedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const documentSchema = new Schema<IDocument>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    fileName: {
      type: String,
      required: true,
      trim: true,
    },
    fileSize: {
      type: Number,
      required: true,
    },
    mimeType: {
      type: String,
      required: true,
    },
    storageReference: {
      type: String,
      required: true,
    },
    processingStatus: {
      type: String,
      enum: ['pending', 'processing', 'ready', 'failed', 'deleting'],
      default: 'pending',
    },
    errorMessage: {
      type: String,
    },
    activeVersionId: {
      type: String,
      required: true,
    },
    pageCount: {
      type: Number,
      default: 0,
    },
    chunkCount: {
      type: Number,
      default: 0,
    },
    versionHistory: {
      type: [documentVersionSchema],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

documentSchema.index({ userId: 1, createdAt: -1 });
documentSchema.index({ userId: 1, processingStatus: 1 });

export function versionToDto(v: IDocumentVersion): DocumentVersionDto {
  return {
    versionId: v.versionId,
    versionNumber: v.versionNumber,
    fileName: v.fileName,
    fileSize: v.fileSize,
    mimeType: v.mimeType,
    pageCount: v.pageCount,
    chunkCount: v.chunkCount,
    ocrPagesCount: v.ocrPagesCount,
    emptyPagesCount: v.emptyPagesCount,
    status: v.status,
    ...(v.errorMessage ? { errorMessage: v.errorMessage } : {}),
    uploadedAt: v.uploadedAt.toISOString(),
  };
}

documentSchema.methods.toDto = function toDto(this: IDocument): DocumentDto {
  return {
    id: this._id.toString(),
    userId: this.userId.toString(),
    fileName: this.fileName,
    fileSize: this.fileSize,
    mimeType: this.mimeType,
    uploadDate: this.createdAt.toISOString(),
    updatedAt: this.updatedAt.toISOString(),
    processingStatus: this.processingStatus,
    ...(this.errorMessage ? { errorMessage: this.errorMessage } : {}),
    activeVersionId: this.activeVersionId,
    pageCount: this.pageCount,
    chunkCount: this.chunkCount,
    versionHistory: this.versionHistory.map(versionToDto),
  };
};

export const DocumentModel: Model<IDocument> =
  mongoose.models.Document || mongoose.model<IDocument>('Document', documentSchema);
