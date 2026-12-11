import { QdrantClient } from '@qdrant/js-client-rest';
import { env } from '../config/env';
import { AppError } from '../utils/AppError';

export interface VectorPointPayload {
  userId: string;
  documentId: string;
  versionId: string;
  documentName: string;
  pageNumber: number;
  chunkIndex: number;
  text: string;
  contentHash: string;
  isTableChunk?: boolean;
}

export interface VectorPointRecord {
  id: string;
  vector: number[];
  payload: VectorPointPayload;
}

export interface VectorSearchParams {
  userId: string;
  activeVersionIds: string[];
  documentIds?: string[];
  queryVector: number[];
  topK: number;
  scoreThreshold: number;
}

export interface VectorSearchHit {
  chunkId: string;
  score: number;
  payload: VectorPointPayload;
}

export interface VectorStore {
  ensureCollection(): Promise<void>;
  upsertChunks(points: VectorPointRecord[]): Promise<void>;
  search(params: VectorSearchParams): Promise<VectorSearchHit[]>;
  countByVersion(userId: string, documentId: string, versionId: string): Promise<number>;
  countByDocument(userId: string, documentId: string): Promise<number>;
  deleteByVersionId(userId: string, documentId: string, versionId: string): Promise<void>;
  deleteByDocumentId(userId: string, documentId: string): Promise<void>;
}

export class QdrantVectorStore implements VectorStore {
  private readonly client: QdrantClient;
  private readonly collectionName: string;
  private collectionReady = false;

  constructor() {
    this.client = new QdrantClient({
      url: env.QDRANT_URL,
      checkCompatibility: false,
      ...(env.QDRANT_API_KEY ? { apiKey: env.QDRANT_API_KEY } : {}),
    });
    this.collectionName = env.QDRANT_COLLECTION;
  }

  async ensureCollection(): Promise<void> {
    if (this.collectionReady) {
      return;
    }

    try {
      const collections = await this.client.getCollections();
      const exists = collections.collections.some((c) => c.name === this.collectionName);

      if (!exists) {
        await this.client.createCollection(this.collectionName, {
          vectors: {
            size: env.GEMINI_EMBEDDING_DIMENSION,
            distance: 'Cosine',
          },
        });
      }

      for (const field of ['userId', 'documentId', 'versionId']) {
        try {
          await this.client.createPayloadIndex(this.collectionName, {
            field_name: field,
            field_schema: 'keyword',
            wait: true,
          });
        } catch {
          // Index may already exist
        }
      }

      this.collectionReady = true;
    } catch (err) {
      throw new AppError(
        503,
        'VECTOR_DB_ERROR',
        `Qdrant connection or collection setup failed: ${err instanceof Error ? err.message : 'Unknown error'}`
      );
    }
  }

  async upsertChunks(points: VectorPointRecord[]): Promise<void> {
    if (points.length === 0) {
      return;
    }
    await this.ensureCollection();

    const batchSize = 100;
    try {
      for (let i = 0; i < points.length; i += batchSize) {
        const batch = points.slice(i, i + batchSize);
        await this.client.upsert(this.collectionName, {
          wait: true,
          points: batch.map((p) => ({
            id: p.id,
            vector: p.vector,
            payload: p.payload as unknown as Record<string, unknown>,
          })),
        });
      }
    } catch (err) {
      throw new AppError(
        503,
        'VECTOR_DB_ERROR',
        `Failed to upsert document vectors into Qdrant: ${err instanceof Error ? err.message : 'Unknown error'}`
      );
    }
  }

  async search(params: VectorSearchParams): Promise<VectorSearchHit[]> {
    // Enforce mandatory ownership + active version scope: never search without activeVersionIds
    if (!params.userId || params.activeVersionIds.length === 0) {
      return [];
    }

    await this.ensureCollection();

    const mustFilters: Array<Record<string, unknown>> = [
      { key: 'userId', match: { value: params.userId } },
      { key: 'versionId', match: { any: params.activeVersionIds } },
    ];

    if (params.documentIds && params.documentIds.length > 0) {
      mustFilters.push({ key: 'documentId', match: { any: params.documentIds } });
    }

    try {
      const results = await this.client.search(this.collectionName, {
        vector: params.queryVector,
        limit: params.topK,
        score_threshold: params.scoreThreshold,
        with_payload: true,
        filter: {
          must: mustFilters,
        },
      });

      return results.map((hit) => ({
        chunkId: String(hit.id),
        score: hit.score,
        payload: hit.payload as unknown as VectorPointPayload,
      }));
    } catch (err) {
      throw new AppError(
        503,
        'VECTOR_DB_ERROR',
        `Qdrant vector search failed: ${err instanceof Error ? err.message : 'Unknown error'}`
      );
    }
  }

  async countByVersion(userId: string, documentId: string, versionId: string): Promise<number> {
    await this.ensureCollection();
    const res = await this.client.count(this.collectionName, {
      exact: true,
      filter: {
        must: [
          { key: 'userId', match: { value: userId } },
          { key: 'documentId', match: { value: documentId } },
          { key: 'versionId', match: { value: versionId } },
        ],
      },
    });
    return res.count;
  }

  async countByDocument(userId: string, documentId: string): Promise<number> {
    await this.ensureCollection();
    const res = await this.client.count(this.collectionName, {
      exact: true,
      filter: {
        must: [
          { key: 'userId', match: { value: userId } },
          { key: 'documentId', match: { value: documentId } },
        ],
      },
    });
    return res.count;
  }

  async deleteByVersionId(userId: string, documentId: string, versionId: string): Promise<void> {
    await this.ensureCollection();
    await this.client.delete(this.collectionName, {
      wait: true,
      filter: {
        must: [
          { key: 'userId', match: { value: userId } },
          { key: 'documentId', match: { value: documentId } },
          { key: 'versionId', match: { value: versionId } },
        ],
      },
    });
  }

  async deleteByDocumentId(userId: string, documentId: string): Promise<void> {
    await this.ensureCollection();
    await this.client.delete(this.collectionName, {
      wait: true,
      filter: {
        must: [
          { key: 'userId', match: { value: userId } },
          { key: 'documentId', match: { value: documentId } },
        ],
      },
    });
  }
}

function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i++) {
    dot += a[i]! * b[i]!;
    normA += a[i]! * a[i]!;
    normB += b[i]! * b[i]!;
  }
  if (normA === 0 || normB === 0) {
    return 0;
  }
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

export class InMemoryVectorStore implements VectorStore {
  private readonly points = new Map<string, VectorPointRecord>();

  async ensureCollection(): Promise<void> {
    return;
  }

  async upsertChunks(points: VectorPointRecord[]): Promise<void> {
    for (const point of points) {
      this.points.set(point.id, point);
    }
  }

  async search(params: VectorSearchParams): Promise<VectorSearchHit[]> {
    if (!params.userId || params.activeVersionIds.length === 0) {
      return [];
    }

    const versionSet = new Set(params.activeVersionIds);
    const docSet =
      params.documentIds && params.documentIds.length > 0 ? new Set(params.documentIds) : null;

    const hits: VectorSearchHit[] = [];

    for (const point of this.points.values()) {
      if (point.payload.userId !== params.userId) {
        continue;
      }
      if (!versionSet.has(point.payload.versionId)) {
        continue;
      }
      if (docSet && !docSet.has(point.payload.documentId)) {
        continue;
      }
      const score = cosineSimilarity(params.queryVector, point.vector);
      if (score >= params.scoreThreshold) {
        hits.push({
          chunkId: point.id,
          score,
          payload: point.payload,
        });
      }
    }

    hits.sort((a, b) => b.score - a.score);
    return hits.slice(0, params.topK);
  }

  async countByVersion(userId: string, documentId: string, versionId: string): Promise<number> {
    let count = 0;
    for (const point of this.points.values()) {
      if (
        point.payload.userId === userId &&
        point.payload.documentId === documentId &&
        point.payload.versionId === versionId
      ) {
        count++;
      }
    }
    return count;
  }

  async countByDocument(userId: string, documentId: string): Promise<number> {
    let count = 0;
    for (const point of this.points.values()) {
      if (point.payload.userId === userId && point.payload.documentId === documentId) {
        count++;
      }
    }
    return count;
  }

  async deleteByVersionId(userId: string, documentId: string, versionId: string): Promise<void> {
    for (const [id, point] of this.points.entries()) {
      if (
        point.payload.userId === userId &&
        point.payload.documentId === documentId &&
        point.payload.versionId === versionId
      ) {
        this.points.delete(id);
      }
    }
  }

  async deleteByDocumentId(userId: string, documentId: string): Promise<void> {
    for (const [id, point] of this.points.entries()) {
      if (point.payload.userId === userId && point.payload.documentId === documentId) {
        this.points.delete(id);
      }
    }
  }

  getAllPoints(): VectorPointRecord[] {
    return Array.from(this.points.values());
  }
}

let vectorStoreInstance: VectorStore = new QdrantVectorStore();

export function getVectorStore(): VectorStore {
  return vectorStoreInstance;
}

export function setVectorStore(store: VectorStore): void {
  vectorStoreInstance = store;
}
