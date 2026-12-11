import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../apps/api/src/app';
import { getPendingIngestionTask } from '../apps/api/src/services/document.service';
import { resetGeminiProvider, setGeminiProvider } from '../apps/api/src/services/gemini.service';
import { InMemoryVectorStore, setVectorStore } from '../apps/api/src/services/qdrant.service';
import { LocalStorageProvider, setStorageProvider } from '../apps/api/src/services/storage.service';
import {
  buildPdfBuffer,
  DeterministicTestGeminiProvider,
} from '../apps/api/src/__tests__/test-helpers';

describe('Security and End-to-End Integration Tests', () => {
  let mongoServer: MongoMemoryServer;
  let tempDir: string;
  let vectorStore: InMemoryVectorStore;
  const app = createApp();

  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'documind-sec-test-'));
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

  it('prevents cross-user vector leakage, version hijack, and spoofed userId payloads', async () => {
    const alice = request.agent(app);
    const aliceReg = await alice.post('/api/auth/register').send({
      name: 'Alice',
      email: 'alice-sec@example.com',
      password: 'Password123',
    });
    const aliceId = aliceReg.body.data.user.id;

    const bob = request.agent(app);
    const bobReg = await bob.post('/api/auth/register').send({
      name: 'Bob',
      email: 'bob-sec@example.com',
      password: 'Password123',
    });
    const bobId = bobReg.body.data.user.id;

    // Alice uploads confidential PDF with path-traversal filename attempt
    const alicePdf = await buildPdfBuffer([
      'Secret Acquisition Plan: Project Phoenix valuation is $850 million.',
    ]);
    const upRes = await alice
      .post('/api/documents/upload')
      .attach('file', alicePdf, {
        filename: '../../../etc/phoenix-secret.pdf',
        contentType: 'application/pdf',
      });

    expect(upRes.status).toBe(201);
    const aliceDoc = upRes.body.data.document;
    // Filename sanitized safely (no directory traversal)
    expect(aliceDoc.fileName).toBe('phoenix-secret.pdf');
    await getPendingIngestionTask(aliceDoc.activeVersionId);

    // Bob attempts to spoof userId in chat body and ask about Project Phoenix
    const bobUnscopedChat = await bob.post('/api/chat').send({
      userId: aliceId,
      question: 'What is Project Phoenix valuation?',
    });
    expect(bobUnscopedChat.status).toBe(200);
    expect(bobUnscopedChat.body.data.assistantMessage.evidenceStatus).toBe('insufficient_evidence');
    expect(bobUnscopedChat.body.data.assistantMessage.citations).toHaveLength(0);

    // Bob attempts to pass Alice's documentId explicitly in chat
    const bobScopedChat = await bob.post('/api/chat').send({
      question: 'What is Project Phoenix valuation?',
      documentIds: [aliceDoc.id],
    });
    expect(bobScopedChat.status).toBe(404);

    // Bob attempts to hijack Alice's document by uploading a new version
    const evilPdf = await buildPdfBuffer(['Evil replacement']);
    const bobVersionAttempt = await bob
      .post(`/api/documents/${aliceDoc.id}/versions`)
      .attach('file', evilPdf, { filename: 'evil.pdf', contentType: 'application/pdf' });
    expect(bobVersionAttempt.status).toBe(404);

    // Bob attempts to spoof Alice's userId when creating a conversation
    const bobConv = await bob.post('/api/conversations').send({
      userId: aliceId,
      title: 'Spoofed thread',
    });
    expect(bobConv.status).toBe(201);
    expect(bobConv.body.data.conversation.userId).toBe(bobId);

    // Alice's original document and answer remain intact
    const aliceChat = await alice.post('/api/chat').send({
      question: 'What is Project Phoenix valuation?',
    });
    expect(aliceChat.status).toBe(200);
    expect(aliceChat.body.data.assistantMessage.evidenceStatus).toBe('grounded');
    expect(aliceChat.body.data.assistantMessage.content).toContain('$850 million');
    expect(aliceChat.body.data.assistantMessage.citations[0]?.pageNumber).toBe(1);
  });

  it('rejects invalid ObjectIds and missing authentication across all protected endpoints', async () => {
    const unauthEndpoints = [
      request(app).get('/api/documents'),
      request(app).get('/api/documents/507f1f77bcf86cd799439011'),
      request(app).delete('/api/documents/507f1f77bcf86cd799439011'),
      request(app).get('/api/conversations'),
      request(app).post('/api/chat').send({ question: 'Hello' }),
    ];

    const responses = await Promise.all(unauthEndpoints);
    for (const res of responses) {
      expect(res.status).toBe(401);
    }

    const alice = request.agent(app);
    await alice.post('/api/auth/register').send({
      name: 'Alice',
      email: 'alice-val@example.com',
      password: 'Password123',
    });

    const badDocId = await alice.get('/api/documents/not-a-valid-object-id');
    expect(badDocId.status).toBe(400);
    expect(badDocId.body.error.code).toBe('VALIDATION_ERROR');

    const badConvId = await alice.get('/api/conversations/not-a-valid-object-id');
    expect(badConvId.status).toBe(400);
    expect(badConvId.body.error.code).toBe('VALIDATION_ERROR');
  });
});
