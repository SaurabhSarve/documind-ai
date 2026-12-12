import { PDFDocument, StandardFonts } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { chunkExtractedPages } from '../services/chunking.service';
import { extractPdfPages, setCustomOcrRunner } from '../services/pdf.service';

async function buildMultiPageTestPdf(): Promise<Buffer> {
  const pdfDoc = await PDFDocument.create();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);

  // Page 1: Regular prose + simulated 2-column table
  const page1 = pdfDoc.addPage([600, 800]);
  page1.drawText('Acme Corp Annual Compliance Policy', { x: 50, y: 740, size: 16, font });
  page1.drawText('All employees must complete annual security training by March 31.', {
    x: 50,
    y: 700,
    size: 11,
    font,
  });

  // Table header and rows with clear column spacing
  page1.drawText('Department', { x: 50, y: 640, size: 11, font });
  page1.drawText('Budget', { x: 260, y: 640, size: 11, font });
  page1.drawText('Headcount', { x: 420, y: 640, size: 11, font });

  page1.drawText('Engineering', { x: 50, y: 620, size: 11, font });
  page1.drawText('$2,400,000', { x: 260, y: 620, size: 11, font });
  page1.drawText('24', { x: 420, y: 620, size: 11, font });

  page1.drawText('Security', { x: 50, y: 600, size: 11, font });
  page1.drawText('$850,000', { x: 260, y: 600, size: 11, font });
  page1.drawText('8', { x: 420, y: 600, size: 11, font });

  // Page 2: Empty / scanned page candidate
  pdfDoc.addPage([600, 800]);

  // Page 3: Long prose for overlap chunking test
  const page3 = pdfDoc.addPage([600, 800]);
  const sentences = Array.from(
    { length: 18 },
    (_, idx) => `Sentence ${idx + 1}: Data retention lasts for exactly seven years under policy section ${idx + 1}.`
  );
  let y = 740;
  for (const s of sentences) {
    page3.drawText(s, { x: 50, y, size: 10, font });
    y -= 24;
  }

  const bytes = await pdfDoc.save();
  return Buffer.from(bytes);
}

describe('PDF Extraction and Chunking Pipeline', () => {
  it('extracts text page-by-page, detects tables, flags empty pages, and preserves page metadata in chunks', async () => {
    const buffer = await buildMultiPageTestPdf();
    const extraction = await extractPdfPages(buffer, { enableOcr: false });

    expect(extraction.pageCount).toBe(3);
    expect(extraction.emptyPagesCount).toBe(1);
    expect(extraction.pages[0]?.pageNumber).toBe(1);
    expect(extraction.pages[0]?.text).toContain('Acme Corp Annual Compliance Policy');
    expect(extraction.pages[0]?.tables.length).toBeGreaterThanOrEqual(1);
    expect(extraction.pages[0]?.tables[0]).toContain('| Department | Budget | Headcount |');
    expect(extraction.pages[0]?.tables[0]).toContain('| Engineering | $2,400,000 | 24 |');

    expect(extraction.pages[1]?.isEmpty).toBe(true);
    expect(extraction.pages[2]?.pageNumber).toBe(3);

    const chunks = chunkExtractedPages({
      userId: 'user-1',
      documentId: 'doc-1',
      versionId: 'ver-1',
      documentName: 'compliance.pdf',
      pages: extraction.pages,
      options: { chunkSize: 350, chunkOverlap: 60 },
    });

    expect(chunks.length).toBeGreaterThanOrEqual(4);
    expect(chunks.every((c) => c.userId === 'user-1')).toBe(true);
    expect(chunks.every((c) => c.documentId === 'doc-1')).toBe(true);
    expect(chunks.every((c) => c.versionId === 'ver-1')).toBe(true);
    expect(chunks.every((c) => c.documentName === 'compliance.pdf')).toBe(true);

    const tableChunk = chunks.find((c) => c.isTableChunk);
    expect(tableChunk).toBeDefined();
    expect(tableChunk?.pageNumber).toBe(1);
    expect(tableChunk?.text).toContain('| Engineering | $2,400,000 | 24 |');

    // Empty page 2 produces zero chunks
    expect(chunks.some((c) => c.pageNumber === 2)).toBe(false);
    // Page 3 splits into multiple overlapping chunks
    const page3Chunks = chunks.filter((c) => c.pageNumber === 3);
    expect(page3Chunks.length).toBeGreaterThan(1);

    // Deterministic chunk IDs across identical runs
    const chunksAgain = chunkExtractedPages({
      userId: 'user-1',
      documentId: 'doc-1',
      versionId: 'ver-1',
      documentName: 'compliance.pdf',
      pages: extraction.pages,
      options: { chunkSize: 350, chunkOverlap: 60 },
    });
    expect(chunksAgain.map((c) => c.chunkId)).toEqual(chunks.map((c) => c.chunkId));
  });

  it('invokes OCR fallback on low-text pages when enabled', async () => {
    const pdfDoc = await PDFDocument.create();
    pdfDoc.addPage([400, 400]);
    const buffer = Buffer.from(await pdfDoc.save());

    setCustomOcrRunner(async () => 'Scanned invoice total: $4,250.00 due net 30');
    try {
      const extraction = await extractPdfPages(buffer, { enableOcr: true });
      expect(extraction.ocrPagesCount).toBe(1);
      expect(extraction.pages[0]?.usedOcr).toBe(true);
      expect(extraction.pages[0]?.text).toContain('$4,250.00');
    } finally {
      setCustomOcrRunner(null);
    }
  });

  it('extracts and chunks a 25-page long PDF preserving every page number', async () => {
    const pdfDoc = await PDFDocument.create();
    const font = await pdfDoc.embedFont(StandardFonts.Helvetica);

    for (let p = 1; p <= 25; p++) {
      const page = pdfDoc.addPage([600, 800]);
      page.drawText(`Long Report Page ${p}: Clause ${p} defines quarterly audit compliance.`, {
        x: 50,
        y: 720,
        size: 11,
        font,
      });
    }

    const buffer = Buffer.from(await pdfDoc.save());
    const extraction = await extractPdfPages(buffer, { enableOcr: false });
    expect(extraction.pageCount).toBe(25);
    expect(extraction.emptyPagesCount).toBe(0);

    const chunks = chunkExtractedPages({
      userId: 'user-long',
      documentId: 'doc-long',
      versionId: 'ver-long',
      documentName: 'long-audit.pdf',
      pages: extraction.pages,
    });

    expect(chunks).toHaveLength(25);
    expect(chunks[0]?.pageNumber).toBe(1);
    expect(chunks[24]?.pageNumber).toBe(25);
    expect(chunks[24]?.text).toContain('Long Report Page 25');
  });
});
