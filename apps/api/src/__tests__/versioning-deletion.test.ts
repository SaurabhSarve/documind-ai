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

describe('Document Versioning and Deletion Lifecycle', () => {
  let mongoServer: MongoMemoryServer;
  let tempDir: string;
  let vectorStore: InMemoryVectorStore;
  let storageProvider: LocalStorageProvider;
  const app = createApp();

  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'documind-lifecycle-test-'));
    storageProvider = new LocalStorageProvider(tempDir);
    setStorageProvider(storageProvider);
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

  it('replaces document version atomically, excludes superseded content, and recovers safely from failed version uploads', async () => {
    const alice = request.agent(app);
    await alice.post('/api/auth/register').send({
      name: 'Alice',
      email: 'alice-ver@example.com',
      password: 'Password123',
    });

    // Upload v1
    const v1Pdf = await buildPdfBuffer([
      'Compensation Policy v1: Annual performance bonus target is 10 percent.',
    ]);
    const up1 = await alice
      .post('/api/documents/upload')
      .attach('file', v1Pdf, { filename: 'comp-policy.pdf', contentType: 'application/pdf' });
    const docV1 = up1.body.data.document;
    await getPendingIngestionTask(docV1.activeVersionId);

    const chatV1 = await alice.post('/api/chat').send({
      question: 'What is the annual performance bonus target?',
      documentIds: [docV1.id],
    });
    expect(chatV1.status).toBe(200);
    expect(chatV1.body.data.assistantMessage.content).toContain('10 percent');

    // Upload v2
    const v2Pdf = await buildPdfBuffer([
      'Compensation Policy v2: Annual performance bonus target is 25 percent.',
    ]);
    const up2 = await alice
      .post(`/api/documents/${docV1.id}/versions`)
      .attach('file', v2Pdf, { filename: 'comp-policy-v2.pdf', contentType: 'application/pdf' });
    expect(up2.status).toBe(201);
    const v2Id = up2.body.data.document.versionHistory.find(
      (v: { versionNumber: number }) => v.versionNumber === 2
    ).versionId;
    await getPendingIngestionTask(v2Id);

    const afterV2 = await alice.get(`/api/documents/${docV1.id}`);
    expect(afterV2.body.data.document.activeVersionId).toBe(v2Id);

    const versionsRes = await alice.get(`/api/documents/${docV1.id}/versions`);
    expect(versionsRes.body.data.versions).toHaveLength(2);
    expect(versionsRes.body.data.versions.find((v: { versionNumber: number }) => v.versionNumber === 1).status).toBe('superseded');
    expect(versionsRes.body.data.versions.find((v: { versionNumber: number }) => v.versionNumber === 2).status).toBe('ready');

    // Old v1 vectors must be removed
    const v1Vectors = await vectorStore.countByVersion(docV1.userId, docV1.id, docV1.activeVersionId);
    expect(v1Vectors).toBe(0);

    // Chat must reflect ONLY v2 (25 percent), never v1 (10 percent)
    const chatV2 = await alice.post('/api/chat').send({
      question: 'What is the annual performance bonus target?',
      documentIds: [docV1.id],
    });
    expect(chatV2.status).toBe(200);
    expect(chatV2.body.data.assistantMessage.content).toContain('25 percent');
    expect(chatV2.body.data.assistantMessage.content).not.toContain('10 percent');

    // Simulate failed v3 upload -> activeVersionId must remain v2!
    const failingGemini: GeminiProvider = {
      async embedDocuments() {
        throw new Error('Simulated v3 embedding outage');
      },
      embedQuery: (q) => new DeterministicTestGeminiProvider().embedQuery(q),
      generateAnswer: (p) => new DeterministicTestGeminiProvider().generateAnswer(p),
    };
    setGeminiProvider(failingGemini);

    const v3Pdf = await buildPdfBuffer(['Compensation Policy v3: Broken upload']);
    const up3 = await alice
      .post(`/api/documents/${docV1.id}/versions`)
      .attach('file', v3Pdf, { filename: 'comp-policy-v3.pdf', contentType: 'application/pdf' });
    expect(up3.status).toBe(201);
    const v3Id = up3.body.data.document.versionHistory.find(
      (v: { versionNumber: number }) => v.versionNumber === 3
    ).versionId;
    await getPendingIngestionTask(v3Id);

    const afterFailedV3 = await alice.get(`/api/documents/${docV1.id}`);
    expect(afterFailedV3.body.data.document.processingStatus).toBe('ready');
    expect(afterFailedV3.body.data.document.activeVersionId).toBe(v2Id);

    const v3Vectors = await vectorStore.countByVersion(docV1.userId, docV1.id, v3Id);
    expect(v3Vectors).toBe(0);

    // Chat still works cleanly using v2
    const chatAfterFail = await alice.post('/api/chat').send({
      question: 'What is the annual performance bonus target?',
      documentIds: [docV1.id],
    });
    expect(chatAfterFail.status).toBe(200);
    expect(chatAfterFail.body.data.assistantMessage.content).toContain('25 percent');
  });

  it('handles partial deletion failure safely and verifies complete cleanup upon retry', async () => {
    const alice = request.agent(app);
    await alice.post('/api/auth/register').send({
      name: 'Alice',
      email: 'alice-del@example.com',
      password: 'Password123',
    });

    const pdf = await buildPdfBuffer(['Confidential Merger Agreement: Project Atlas closes July 1.']);
    const upRes = await alice
      .post('/api/documents/upload')
      .attach('file', pdf, { filename: 'merger.pdf', contentType: 'application/pdf' });
    const doc = upRes.body.data.document;
    await getPendingIngestionTask(doc.activeVersionId);

    const convRes = await alice.post('/api/chat').send({
      question: 'When does Project Atlas close?',
      documentIds: [doc.id],
    });
    const convId = convRes.body.data.conversationId;

    // Simulate transient Qdrant failure during deletion
    const originalDeleteByDoc = vectorStore.deleteByDocumentId.bind(vectorStore);
    let shouldFail = true;
    vectorStore.deleteByDocumentId = async (uid, did) => {
      if (shouldFail) {
        throw new Error('Transient Qdrant outage');
      }
      return originalDeleteByDoc(uid, did);
    };

    const failDel = await alice.delete(`/api/documents/${doc.id}`);
    expect(failDel.status).toBe(500);

    // Document in 'deleting' state is excluded from listing and RAG retrieval immediately
    const listDuringDeleting = await alice.get('/api/documents');
    expect(listDuringDeleting.body.data.documents).toHaveLength(0);

    const ragDuringDeleting = await alice.post('/api/chat').send({
      question: 'When does Project Atlas close?',
    });
    expect(ragDuringDeleting.body.data.assistantMessage.evidenceStatus).toBe('insufficient_evidence');

    // Retry deletion once vector store recovers
    shouldFail = false;
    const retryDel = await alice.delete(`/api/documents/${doc.id}`);
    expect(retryDel.status).toBe(200);

    expect(await vectorStore.countByDocument(doc.userId, doc.id)).toBe(0);
    expect(await storageProvider.exists(`${doc.userId}/${doc.id}/${doc.activeVersionId}_merger.pdf`)).toBe(false);

    // Conversation selectedDocumentIds cleaned up
    const convAfter = await alice.get(`/api/conversations/${convId}`);
    expect(convAfter.body.data.conversation.selectedDocumentIds).toEqual([]);
  });
});
