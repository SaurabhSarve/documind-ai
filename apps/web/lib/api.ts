import {
  ApiResponse,
  ChatResponseDto,
  ConversationDto,
  ConversationSummaryDto,
  DocumentDto,
  DocumentVersionDto,
  HealthResponseDto,
  UserDto,
} from '@documind/shared';

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, '') || 'http://localhost:4000';

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function requestJson<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (!(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers,
      credentials: 'include',
    });
  } catch {
    throw new ApiClientError(
      0,
      'NETWORK_ERROR',
      'Unable to connect to DocuMind API. Verify the backend server is running.'
    );
  }

  const json = (await response.json().catch(() => null)) as ApiResponse<T> | null;
  if (!response.ok || !json || !json.success) {
    if (response.status === 401 && typeof window !== 'undefined' && path !== '/api/auth/me' && path !== '/api/auth/login') {
      window.dispatchEvent(new CustomEvent('documind:unauthorized'));
    }
    const err = json && !json.success ? json.error : null;
    throw new ApiClientError(
      response.status,
      err?.code ?? 'INTERNAL_ERROR',
      err?.message ?? `Request failed with status ${response.status}`,
      err?.details
    );
  }

  return json.data;
}

export function uploadWithProgress<T>(
  path: string,
  formData: FormData,
  onProgress?: (percent: number) => void
): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API_BASE}${path}`, true);
    xhr.withCredentials = true;

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };

    xhr.onload = () => {
      try {
        const json = JSON.parse(xhr.responseText) as ApiResponse<T>;
        if (xhr.status >= 200 && xhr.status < 300 && json.success) {
          resolve(json.data);
        } else {
          if (xhr.status === 401 && typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('documind:unauthorized'));
          }
          const err = !json.success ? json.error : null;
          reject(
            new ApiClientError(
              xhr.status,
              err?.code ?? 'UPLOAD_ERROR',
              err?.message ?? 'Upload failed.'
            )
          );
        }
      } catch {
        reject(new ApiClientError(xhr.status, 'UPLOAD_ERROR', 'Unexpected server response.'));
      }
    };

    xhr.onerror = () => {
      reject(
        new ApiClientError(
          0,
          'NETWORK_ERROR',
          'Upload failed due to a network error. Ensure the backend server is running.'
        )
      );
    };

    xhr.send(formData);
  });
}

export const api = {
  health: () => requestJson<HealthResponseDto>('/api/health'),

  register: (payload: { name: string; email: string; password: string }) =>
    requestJson<{ user: UserDto }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  login: (payload: { email: string; password: string }) =>
    requestJson<{ user: UserDto }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  logout: () =>
    requestJson<{ message: string }>('/api/auth/logout', {
      method: 'POST',
    }),

  me: () => requestJson<{ user: UserDto }>('/api/auth/me'),

  listDocuments: (params?: { search?: string; status?: string }) => {
    const sp = new URLSearchParams();
    if (params?.search) sp.set('search', params.search);
    if (params?.status) sp.set('status', params.status);
    const qs = sp.toString();
    return requestJson<{ documents: DocumentDto[] }>(`/api/documents${qs ? `?${qs}` : ''}`);
  },

  getDocument: (id: string) => requestJson<{ document: DocumentDto }>(`/api/documents/${id}`),

  fetchDocumentBlobUrl: async (id: string): Promise<string> => {
    const res = await fetch(`${API_BASE}/api/documents/${id}/content`, {
      credentials: 'include',
    });
    if (!res.ok) {
      if (res.status === 401 && typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('documind:unauthorized'));
      }
      throw new ApiClientError(res.status, 'PREVIEW_ERROR', 'Unable to load PDF preview.');
    }
    const blob = await res.blob();
    return URL.createObjectURL(blob);
  },

  deleteDocument: (id: string) =>
    requestJson<{ deleted: boolean; documentId: string }>(`/api/documents/${id}`, {
      method: 'DELETE',
    }),

  getDocumentVersions: (id: string) =>
    requestJson<{ versions: DocumentVersionDto[] }>(`/api/documents/${id}/versions`),

  uploadDocuments: (files: File[], onProgress?: (percent: number) => void) => {
    const fd = new FormData();
    files.forEach((f) => fd.append('files', f));
    return uploadWithProgress<{ document: DocumentDto; documents: DocumentDto[] }>(
      '/api/documents/upload',
      fd,
      onProgress
    );
  },

  uploadNewVersion: (documentId: string, file: File, onProgress?: (percent: number) => void) => {
    const fd = new FormData();
    fd.append('file', file);
    return uploadWithProgress<{ document: DocumentDto }>(
      `/api/documents/${documentId}/versions`,
      fd,
      onProgress
    );
  },

  sendChat: (payload: {
    question: string;
    conversationId?: string;
    documentIds?: string[];
  }) =>
    requestJson<ChatResponseDto>('/api/chat', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listConversations: () =>
    requestJson<{ conversations: ConversationSummaryDto[] }>('/api/conversations'),

  getConversation: (id: string) =>
    requestJson<{ conversation: ConversationDto }>(`/api/conversations/${id}`),

  deleteConversation: (id: string) =>
    requestJson<{ deleted: boolean; conversationId: string }>(`/api/conversations/${id}`, {
      method: 'DELETE',
    }),
};
