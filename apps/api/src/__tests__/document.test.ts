import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { PDFDocument } from 'pdf-lib';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { getPendingIngestionTask } from '../services/document.service';
import { resetGeminiProvider, setGeminiProvider } from '../services/gemini.service';
import { InMemoryVectorStore, setVectorStore } from '../services/qdrant.service';
import { LocalStorageProvider, setStorageProvider } from '../services/storage.service';
import { DeterministicTestGeminiProvider } from './test-helpers';

async function createSamplePdfBuffer(text: string): Promise<Buffer> {
  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([600, 400]);
  page.drawText(text, { x: 50, y: 350, size: 14 });
  const bytes = await pdfDoc.save();
  return Buffer.from(bytes);
}

describe('Document Management API', () => {
  let mongoServer: MongoMemoryServer;
  let tempUploadDir: string;
  const app = createApp();

  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
    tempUploadDir = await fs.mkdtemp(path.join(os.tmpdir(), 'documind-docs-test-'));
    setStorageProvider(new LocalStorageProvider(tempUploadDir));
  });

  afterAll(async () => {
    resetGeminiProvider();
    await mongoose.disconnect();
    await mongoServer.stop();
    await fs.rm(tempUploadDir, { recursive: true, force: true });
  });

  beforeEach(async () => {
    const collections = mongoose.connection.collections;
    for (const key of Object.keys(collections)) {
      await collections[key]?.deleteMany({});
    }
    setVectorStore(new InMemoryVectorStore());
    setGeminiProvider(new DeterministicTestGeminiProvider());
  });

  it('uploads a PDF, lists/searches it, enforces user isolation, and deletes it', async () => {
    const alice = request.agent(app);
    await alice.post('/api/auth/register').send({
      name: 'Alice',
      email: 'alice-doc@example.com',
      password: 'Password123',
    });

    const bob = request.agent(app);
    await bob.post('/api/auth/register').send({
      name: 'Bob',
      email: 'bob-doc@example.com',
      password: 'Password123',
    });

    const pdfBuffer = await createSamplePdfBuffer('Quarterly Financial Report 2026');

    const uploadRes = await alice
      .post('/api/documents/upload')
      .attach('file', pdfBuffer, { filename: 'q1-report.pdf', contentType: 'application/pdf' });

    expect(uploadRes.status).toBe(201);
    expect(uploadRes.body.success).toBe(true);
    const doc = uploadRes.body.data.document;
    expect(doc.fileName).toBe('q1-report.pdf');
    expect(doc.versionHistory).toHaveLength(1);

    await getPendingIngestionTask(doc.activeVersionId);

    // Search by filename
    const searchRes = await alice.get('/api/documents?search=q1-report');
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.data.documents).toHaveLength(1);

    // Cross-user isolation: Bob cannot read or delete Alice's document
    const bobList = await bob.get('/api/documents');
    expect(bobList.status).toBe(200);
    expect(bobList.body.data.documents).toHaveLength(0);

    const bobGet = await bob.get(`/api/documents/${doc.id}`);
    expect(bobGet.status).toBe(404);

    const bobDelete = await bob.delete(`/api/documents/${doc.id}`);
    expect(bobDelete.status).toBe(404);

    const bobPreview = await bob.get(`/api/documents/${doc.id}/content`);
    expect(bobPreview.status).toBe(404);

    const alicePreview = await alice.get(`/api/documents/${doc.id}/content`);
    expect(alicePreview.status).toBe(200);
    expect(alicePreview.headers['content-type']).toContain('application/pdf');
    expect(Buffer.from(alicePreview.body).subarray(0, 5).toString('ascii')).toBe('%PDF-');

    // Alice can delete her own document
    const aliceDelete = await alice.delete(`/api/documents/${doc.id}`);
    expect(aliceDelete.status).toBe(200);

    const aliceGetAfter = await alice.get(`/api/documents/${doc.id}`);
    expect(aliceGetAfter.status).toBe(404);
  });

  it('rejects non-PDF files even when renamed to .pdf', async () => {
    const alice = request.agent(app);
    await alice.post('/api/auth/register').send({
      name: 'Alice',
      email: 'alice-bad@example.com',
      password: 'Password123',
    });

    const fakePdf = Buffer.from('This is plain text pretending to be a PDF');
    const res = await alice
      .post('/api/documents/upload')
      .attach('file', fakePdf, { filename: 'spoofed.pdf', contentType: 'application/pdf' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_FILE');
  });
});
