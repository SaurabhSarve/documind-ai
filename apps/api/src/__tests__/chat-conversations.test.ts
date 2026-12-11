import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { getPendingIngestionTask } from '../services/document.service';
import { resetGeminiProvider, setGeminiProvider } from '../services/gemini.service';
import { InMemoryVectorStore, setVectorStore } from '../services/qdrant.service';
import { LocalStorageProvider, setStorageProvider } from '../services/storage.service';
import { buildPdfBuffer, DeterministicTestGeminiProvider } from './test-helpers';

describe('Chat and Conversation Management API', () => {
  let mongoServer: MongoMemoryServer;
  let tempDir: string;
  const app = createApp();

  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'documind-chat-test-'));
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
    setVectorStore(new InMemoryVectorStore());
    setGeminiProvider(new DeterministicTestGeminiProvider());
  });

  it('creates multiple conversations, answers multi-document questions with citations, enforces isolation, and deletes conversations', async () => {
    const alice = request.agent(app);
    await alice.post('/api/auth/register').send({
      name: 'Alice',
      email: 'alice-chat@example.com',
      password: 'Password123',
    });

    const bob = request.agent(app);
    await bob.post('/api/auth/register').send({
      name: 'Bob',
      email: 'bob-chat@example.com',
      password: 'Password123',
    });

    const pdf1 = await buildPdfBuffer([
      'Pricing Guide: Enterprise license costs $499 per seat annually with SLA support.',
    ]);
    const pdf2 = await buildPdfBuffer([
      'Security Whitepaper: All customer PDFs are encrypted at rest using AES-256.',
    ]);

    const up1 = await alice
      .post('/api/documents/upload')
      .attach('file', pdf1, { filename: 'pricing.pdf', contentType: 'application/pdf' });
    const up2 = await alice
      .post('/api/documents/upload')
      .attach('file', pdf2, { filename: 'security.pdf', contentType: 'application/pdf' });

    const doc1 = up1.body.data.document;
    const doc2 = up2.body.data.document;
    await Promise.all([
      getPendingIngestionTask(doc1.activeVersionId),
      getPendingIngestionTask(doc2.activeVersionId),
    ]);

    // Conversation 1: multi-doc question
    const chat1 = await alice.post('/api/chat').send({
      question: 'What is the enterprise license cost and SLA support?',
      documentIds: [doc1.id, doc2.id],
    });
    expect(chat1.status).toBe(200);
    expect(chat1.body.data.conversationId).toBeDefined();
    expect(chat1.body.data.assistantMessage.citations.length).toBeGreaterThanOrEqual(1);

    // Follow-up in same conversation
    const chat1Followup = await alice.post('/api/chat').send({
      conversationId: chat1.body.data.conversationId,
      question: 'Does enterprise include SLA support?',
    });
    expect(chat1Followup.status).toBe(200);
    expect(chat1Followup.body.data.conversationId).toBe(chat1.body.data.conversationId);

    // Conversation 2: separate thread scoped to doc2 only
    const chat2 = await alice.post('/api/chat').send({
      question: 'How are PDFs encrypted at rest?',
      documentIds: [doc2.id],
    });
    expect(chat2.status).toBe(200);
    expect(chat2.body.data.conversationId).not.toBe(chat1.body.data.conversationId);

    // List conversations
    const listRes = await alice.get('/api/conversations');
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.conversations).toHaveLength(2);

    // Get full conversation
    const getRes = await alice.get(`/api/conversations/${chat1.body.data.conversationId}`);
    expect(getRes.status).toBe(200);
    expect(getRes.body.data.conversation.messages).toHaveLength(4);

    // Cross-user isolation: Bob cannot view, append to, or delete Alice's conversation
    const bobList = await bob.get('/api/conversations');
    expect(bobList.body.data.conversations).toHaveLength(0);

    const bobGet = await bob.get(`/api/conversations/${chat1.body.data.conversationId}`);
    expect(bobGet.status).toBe(404);

    const bobPost = await bob.post('/api/chat').send({
      conversationId: chat1.body.data.conversationId,
      question: 'Leak Alice data',
    });
    expect(bobPost.status).toBe(404);

    const bobDel = await bob.delete(`/api/conversations/${chat1.body.data.conversationId}`);
    expect(bobDel.status).toBe(404);

    // Alice deletes conversation 1
    const delRes = await alice.delete(`/api/conversations/${chat1.body.data.conversationId}`);
    expect(delRes.status).toBe(200);

    const listAfter = await alice.get('/api/conversations');
    expect(listAfter.body.data.conversations).toHaveLength(1);
  });
});
