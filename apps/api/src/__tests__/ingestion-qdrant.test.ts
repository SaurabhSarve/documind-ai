import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { getPendingIngestionTask } from '../services/document.service';
import { GeminiProvider, resetGeminiProvider, setGeminiProvider } from '../services/gemini.service';
import { InMemoryVectorStore, setVectorStore } from '../services/qdrant.service';
import { LocalStorageProvider, setStorageProvider } from '../services/storage.service';
import { buildPdfBuffer, DeterministicTestGeminiProvider } from './test-helpers';

describe('Document Ingestion, Embeddings, and Vector Isolation', () => {
  let mongoServer: MongoMemoryServer;
  let tempDir: string;
  let vectorStore: InMemoryVectorStore;
  const app = createApp();

  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'documind-ingest-test-'));
    setStorageProvider(new LocalStorageProvider(tempDir));
  });

  afterAll(async () => {
    resetGeminiProvider();
    await mongoose.disconnect();
    await mongoServer.stop();
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  beforeEach(async () => {
    const collections = mongoose.connection.collections;
    for (const key of Object.keys(collections)) {
      await collections[key]?.deleteMany({});
    }
    vectorStore = new InMemoryVectorStore();
    setVectorStore(vectorStore);
    setGeminiProvider(new DeterministicTestGeminiProvider());
  });

  it('ingests PDF, generates embeddings, stores vectors with metadata, and enforces user-level search isolation', async () => {
    const alice = request.agent(app);
    await alice.post('/api/auth/register').send({
      name: 'Alice',
      email: 'alice-vec@example.com',
      password: 'Password123',
    });

    const bob = request.agent(app);
    await bob.post('/api/auth/register').send({
      name: 'Bob',
      email: 'bob-vec@example.com',
      password: 'Password123',
    });

    const pdf = await buildPdfBuffer([
      'Page one: Cloud architecture uses Kubernetes clusters and Qdrant vector storage.',
      'Page two: Disaster recovery target RPO is 15 minutes and RTO is 1 hour.',
    ]);

    const uploadRes = await alice
      .post('/api/documents/upload')
      .attach('file', pdf, { filename: 'architecture-spec.pdf', contentType: 'application/pdf' });

    expect(uploadRes.status).toBe(201);
    const uploadedDoc = uploadRes.body.data.document;
    await getPendingIngestionTask(uploadedDoc.activeVersionId);

    const readyRes = await alice.get(`/api/documents/${uploadedDoc.id}`);
    expect(readyRes.status).toBe(200);
    expect(readyRes.body.data.document.processingStatus).toBe('ready');
    expect(readyRes.body.data.document.pageCount).toBe(2);
    expect(readyRes.body.data.document.chunkCount).toBe(2);

    const points = vectorStore.getAllPoints();
    expect(points).toHaveLength(2);
    expect(points[0]?.payload.documentName).toBe('architecture-spec.pdf');
    expect(points[0]?.payload.pageNumber).toBe(1);
    expect(points[1]?.payload.pageNumber).toBe(2);

    const aliceUserId = readyRes.body.data.document.userId;
    const bobMe = await bob.get('/api/auth/me');
    const bobUserId = bobMe.body.data.user.id;

    const queryVec = await new DeterministicTestGeminiProvider().embedQuery(
      'disaster recovery RPO RTO'
    );

    // Bob querying with Alice's activeVersionId is STILL blocked by userId filter
    const bobSearch = await vectorStore.search({
      userId: bobUserId,
      activeVersionIds: [uploadedDoc.activeVersionId],
      queryVector: queryVec,
      topK: 5,
      scoreThreshold: 0.1,
    });
    expect(bobSearch).toHaveLength(0);

    // Alice gets exact page 2 hit
    const aliceSearch = await vectorStore.search({
      userId: aliceUserId,
      activeVersionIds: [uploadedDoc.activeVersionId],
      queryVector: queryVec,
      topK: 5,
      scoreThreshold: 0.1,
    });
    expect(aliceSearch.length).toBeGreaterThanOrEqual(1);
    expect(aliceSearch[0]?.payload.pageNumber).toBe(2);
  });

  it('marks document failed and leaves zero orphaned vectors when embedding fails', async () => {
    const failingGemini: GeminiProvider = {
      async embedDocuments() {
        throw new Error('Simulated Gemini quota failure');
      },
      async embedQuery() {
        return [1, 0];
      },
      async generateAnswer() {
        return '';
      },
    };
    setGeminiProvider(failingGemini);

    const alice = request.agent(app);
    await alice.post('/api/auth/register').send({
      name: 'Alice',
      email: 'alice-fail@example.com',
      password: 'Password123',
    });

    const pdf = await buildPdfBuffer(['Valid PDF text for embedding failure test.']);
    const uploadRes = await alice
      .post('/api/documents/upload')
      .attach('file', pdf, { filename: 'fail-doc.pdf', contentType: 'application/pdf' });

    const doc = uploadRes.body.data.document;
    await getPendingIngestionTask(doc.activeVersionId);

    const statusRes = await alice.get(`/api/documents/${doc.id}`);
    expect(statusRes.body.data.document.processingStatus).toBe('failed');
    expect(statusRes.body.data.document.errorMessage).toContain('Simulated Gemini quota failure');
    expect(vectorStore.getAllPoints()).toHaveLength(0);
  });
});
