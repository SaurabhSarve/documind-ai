export type ProcessingStatus = 'pending' | 'processing' | 'ready' | 'failed' | 'deleting';

export type VersionStatus = 'processing' | 'ready' | 'superseded' | 'failed';

export type EvidenceStatus = 'grounded' | 'insufficient_evidence' | 'error';

export type MessageRole = 'user' | 'assistant';

export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'RATE_LIMITED'
  | 'INVALID_FILE'
  | 'FILE_TOO_LARGE'
  | 'AI_NOT_CONFIGURED'
  | 'AI_SERVICE_ERROR'
  | 'VECTOR_DB_ERROR'
  | 'PROCESSING_ERROR'
  | 'INTERNAL_ERROR';

export interface ApiErrorDetail {
  code: ErrorCode;
  message: string;
  details?: unknown;
}

export interface ApiErrorResponse {
  success: false;
  error: ApiErrorDetail;
}

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
}

export type ApiResponse<T> = ApiSuccessResponse<T> | ApiErrorResponse;

export interface UserDto {
  id: string;
  name: string;
  email: string;
  createdAt: string;
}

export interface DocumentVersionDto {
  versionId: string;
  versionNumber: number;
  fileName: string;
  fileSize: number;
  mimeType: string;
  pageCount: number;
  chunkCount: number;
  ocrPagesCount: number;
  emptyPagesCount: number;
  status: VersionStatus;
  errorMessage?: string;
  uploadedAt: string;
}

export interface DocumentDto {
  id: string;
  userId: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
  uploadDate: string;
  updatedAt: string;
  processingStatus: ProcessingStatus;
  errorMessage?: string;
  activeVersionId: string;
  pageCount: number;
  chunkCount: number;
  versionHistory: DocumentVersionDto[];
}

export interface CitationDto {
  chunkId: string;
  documentId: string;
  documentName: string;
  versionId: string;
  pageNumber: number;
  chunkIndex: number;
  excerpt: string;
}

export interface MessageDto {
  id: string;
  role: MessageRole;
  content: string;
  citations: CitationDto[];
  evidenceStatus?: EvidenceStatus;
  createdAt: string;
}

export interface ConversationSummaryDto {
  id: string;
  title: string;
  selectedDocumentIds: string[];
  messageCount: number;
  lastMessagePreview?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ConversationDto {
  id: string;
  userId: string;
  title: string;
  selectedDocumentIds: string[];
  messages: MessageDto[];
  createdAt: string;
  updatedAt: string;
}

export interface ChatResponseDto {
  conversationId: string;
  conversationTitle: string;
  userMessage: MessageDto;
  assistantMessage: MessageDto;
  usedDocumentIds: string[];
}

export interface HealthResponseDto {
  status: 'ok' | 'degraded';
  timestamp: string;
  services: {
    mongodb: 'connected' | 'disconnected';
    qdrant: 'connected' | 'disconnected';
    geminiConfigured: boolean;
  };
  models: {
    embeddingModel: string;
    generationModel: string;
  };
}
