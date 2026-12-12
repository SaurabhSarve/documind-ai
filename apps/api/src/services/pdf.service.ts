import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { env } from '../config/env';
import { AppError } from '../utils/AppError';

export interface ExtractedPage {
  pageNumber: number;
  text: string;
  tables: string[];
  usedOcr: boolean;
  isEmpty: boolean;
}

export interface PdfExtractionResult {
  pageCount: number;
  pages: ExtractedPage[];
  ocrPagesCount: number;
  emptyPagesCount: number;
}

interface PositionedTextItem {
  str: string;
  x: number;
  y: number;
  width: number;
}

interface RowGroup {
  y: number;
  cells: Array<{ x: number; text: string }>;
}

async function loadPdfJs() {
  return import('pdfjs-dist/legacy/build/pdf.mjs');
}

function groupItemsIntoRows(items: PositionedTextItem[]): RowGroup[] {
  const clean = items
    .filter((item) => item.str.trim().length > 0)
    .sort((a, b) => {
      if (Math.abs(a.y - b.y) > 3.5) {
        return b.y - a.y; // top to bottom
      }
      return a.x - b.x; // left to right
    });

  const rows: Array<{ y: number; items: PositionedTextItem[] }> = [];

  for (const item of clean) {
    const lastRow = rows[rows.length - 1];
    if (lastRow && Math.abs(lastRow.y - item.y) <= 3.5) {
      lastRow.items.push(item);
    } else {
      rows.push({ y: item.y, items: [item] });
    }
  }

  return rows.map((row) => {
    const sorted = [...row.items].sort((a, b) => a.x - b.x);
    const cells: Array<{ x: number; text: string }> = [];

    for (const item of sorted) {
      const prev = cells[cells.length - 1];
      if (!prev) {
        cells.push({ x: item.x, text: item.str.trim() });
        continue;
      }
      // Estimate previous cell's right edge roughly or gap between x positions
      const gap = item.x - prev.x;
      // If items are close horizontally (or same phrase), merge into one cell; otherwise treat as separate column
      const approxPrevWidth = Math.max(prev.text.length * 4.5, 10);
      if (gap - approxPrevWidth <= 14) {
        prev.text = `${prev.text} ${item.str.trim()}`.replace(/\s+/g, ' ');
      } else {
        cells.push({ x: item.x, text: item.str.trim() });
      }
    }

    return { y: row.y, cells };
  });
}

function formatTableBlock(tableRows: RowGroup[]): string {
  const maxCols = tableRows.reduce((max, r) => Math.max(max, r.cells.length), 0);
  if (maxCols < 2 || tableRows.length < 2) {
    return tableRows.map((r) => r.cells.map((c) => c.text).join(' ')).join('\n');
  }

  const normalizeRow = (r: RowGroup): string[] => {
    const padded = r.cells.map((c) => c.text.replace(/\|/g, '\\|'));
    while (padded.length < maxCols) {
      padded.push('');
    }
    return padded;
  };

  const header = normalizeRow(tableRows[0]!);
  const separator = Array.from({ length: maxCols }, () => '---');
  const body = tableRows.slice(1).map(normalizeRow);

  const lines = [
    `| ${header.join(' | ')} |`,
    `| ${separator.join(' | ')} |`,
    ...body.map((row) => `| ${row.join(' | ')} |`),
  ];

  return lines.join('\n');
}

function reconstructPageTextAndTables(items: PositionedTextItem[]): {
  text: string;
  tables: string[];
} {
  const rows = groupItemsIntoRows(items);
  if (rows.length === 0) {
    return { text: '', tables: [] };
  }

  const outputBlocks: string[] = [];
  const tables: string[] = [];
  let i = 0;

  while (i < rows.length) {
    const row = rows[i]!;
    // Detect candidate table start: >= 2 consecutive rows each having >= 2 separated columns
    if (row.cells.length >= 2) {
      let j = i;
      while (j < rows.length && rows[j]!.cells.length >= 2) {
        j++;
      }
      if (j - i >= 2) {
        const tableRows = rows.slice(i, j);
        const markdownTable = formatTableBlock(tableRows);
        tables.push(markdownTable);
        outputBlocks.push(markdownTable);
        i = j;
        continue;
      }
    }

    // Normal prose row: collect consecutive single-flow rows into paragraph
    const proseLines: string[] = [];
    while (
      i < rows.length &&
      !(rows[i]!.cells.length >= 2 && i + 1 < rows.length && rows[i + 1]!.cells.length >= 2)
    ) {
      const current = rows[i]!;
      proseLines.push(current.cells.map((c) => c.text).join(' '));
      const next = rows[i + 1];
      if (next && Math.abs(current.y - next.y) > 22) {
        i++;
        break;
      }
      i++;
    }
    outputBlocks.push(proseLines.join('\n'));
  }

  return {
    text: outputBlocks.join('\n\n').trim(),
    tables,
  };
}

export type OcrRunner = (pngBuffer: Buffer) => Promise<string>;

let customOcrRunner: OcrRunner | null = null;

export function setCustomOcrRunner(runner: OcrRunner | null): void {
  customOcrRunner = runner;
}

async function defaultOcrRunner(pngBuffer: Buffer): Promise<string> {
  const { createWorker } = await import('tesseract.js');
  const cachePath = path.join(os.tmpdir(), 'documind-tesseract');
  await fs.mkdir(cachePath, { recursive: true });
  const worker = await createWorker('eng', 1, { cachePath });
  try {
    const {
      data: { text },
    } = await worker.recognize(pngBuffer);
    return (text ?? '').trim();
  } finally {
    await worker.terminate();
  }
}

async function renderPageToPng(page: unknown): Promise<Buffer | null> {
  try {
    const { createCanvas } = await import('@napi-rs/canvas');
    const pdfPage = page as {
      getViewport: (opts: { scale: number }) => { width: number; height: number };
      render: (opts: {
        canvasContext: unknown;
        viewport: { width: number; height: number };
      }) => { promise: Promise<void> };
    };
    const viewport = pdfPage.getViewport({ scale: 2.0 });
    const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
    const context = canvas.getContext('2d');
    await pdfPage.render({ canvasContext: context, viewport }).promise;
    return canvas.toBuffer('image/png');
  } catch {
    return null;
  }
}

export async function extractPdfPages(
  buffer: Buffer,
  options: { enableOcr?: boolean } = {}
): Promise<PdfExtractionResult> {
  const enableOcr = options.enableOcr ?? env.ENABLE_OCR;
  const pdfjs = await loadPdfJs();

  let pdfDocument: Awaited<ReturnType<typeof pdfjs.getDocument>['promise']>;
  try {
    const loadingTask = pdfjs.getDocument({
      data: new Uint8Array(buffer),
      verbosity: 0,
      useSystemFonts: true,
      disableFontFace: true,
      isEvalSupported: false,
    });
    pdfDocument = await loadingTask.promise;
  } catch (err) {
    throw new AppError(
      422,
      'PROCESSING_ERROR',
      `Failed to parse PDF document: ${err instanceof Error ? err.message : 'Unknown error'}`
    );
  }

  const pageCount = pdfDocument.numPages;
  if (pageCount <= 0) {
    throw new AppError(422, 'PROCESSING_ERROR', 'PDF document contains no pages.');
  }

  const pages: ExtractedPage[] = [];
  let ocrPagesCount = 0;
  let emptyPagesCount = 0;

  try {
    for (let pageNumber = 1; pageNumber <= pageCount; pageNumber++) {
      const page = await pdfDocument.getPage(pageNumber);
      const textContent = await page.getTextContent();

      const positionedItems: PositionedTextItem[] = [];
      for (const rawItem of textContent.items) {
        if ('str' in rawItem && Array.isArray(rawItem.transform)) {
          positionedItems.push({
            str: rawItem.str,
            x: Number(rawItem.transform[4] ?? 0),
            y: Number(rawItem.transform[5] ?? 0),
            width: Number(rawItem.width ?? 0),
          });
        }
      }

      let { text, tables } = reconstructPageTextAndTables(positionedItems);
      let usedOcr = false;

      if (text.replace(/\s+/g, '').length < 25 && enableOcr) {
        const pngBuffer = await renderPageToPng(page);
        if (pngBuffer) {
          try {
            const runner = customOcrRunner ?? defaultOcrRunner;
            const ocrText = await runner(pngBuffer);
            if (ocrText.replace(/\s+/g, '').length >= 10) {
              text = ocrText.trim();
              usedOcr = true;
              ocrPagesCount++;
            }
          } catch {
            // OCR unavailable (e.g., offline environment without traineddata); continue gracefully
          }
        }
      }

      const isEmpty = text.replace(/\s+/g, '').length === 0;
      if (isEmpty) {
        emptyPagesCount++;
      }

      pages.push({
        pageNumber,
        text,
        tables,
        usedOcr,
        isEmpty,
      });
    }
  } finally {
    await pdfDocument.destroy();
  }

  return {
    pageCount,
    pages,
    ocrPagesCount,
    emptyPagesCount,
  };
}
