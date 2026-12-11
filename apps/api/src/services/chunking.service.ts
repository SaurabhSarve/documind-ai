import crypto from 'crypto';
import { v5 as uuidv5 } from 'uuid';
import { env } from '../config/env';
import { ExtractedPage } from './pdf.service';

const CHUNK_UUID_NAMESPACE = '6ba7b810-9dad-11d1-80b4-00c04fd430c8';

export interface DocumentChunk {
  chunkId: string;
  userId: string;
  documentId: string;
  versionId: string;
  documentName: string;
  pageNumber: number;
  chunkIndex: number;
  text: string;
  contentHash: string;
  isTableChunk: boolean;
}

export interface ChunkingOptions {
  chunkSize?: number;
  chunkOverlap?: number;
}

function hashText(text: string): string {
  return crypto.createHash('sha256').update(text).digest('hex');
}

function isMarkdownTableBlock(block: string): boolean {
  const lines = block.trim().split('\n');
  return (
    lines.length >= 2 &&
    lines[0]!.trim().startsWith('|') &&
    /^\|[\s\-:|]+\|$/.test(lines[1]!.trim())
  );
}

function splitLargeTable(tableBlock: string, maxChars: number): string[] {
  const lines = tableBlock.trim().split('\n');
  if (lines.length <= 3) {
    return [tableBlock.trim()];
  }

  const headerLines = lines.slice(0, 2);
  const headerText = headerLines.join('\n');
  const dataRows = lines.slice(2);

  const chunks: string[] = [];
  let currentRows: string[] = [];
  let currentLength = headerText.length;

  for (const row of dataRows) {
    if (currentRows.length > 0 && currentLength + row.length + 1 > maxChars) {
      chunks.push(`${headerText}\n${currentRows.join('\n')}`);
      currentRows = [row];
      currentLength = headerText.length + row.length + 1;
    } else {
      currentRows.push(row);
      currentLength += row.length + 1;
    }
  }

  if (currentRows.length > 0) {
    chunks.push(`${headerText}\n${currentRows.join('\n')}`);
  }

  return chunks;
}

function splitProseAtBoundaries(text: string, chunkSize: number, chunkOverlap: number): string[] {
  const cleaned = text.trim();
  if (!cleaned) {
    return [];
  }
  if (cleaned.length <= chunkSize) {
    return [cleaned];
  }

  const results: string[] = [];
  let start = 0;

  while (start < cleaned.length) {
    let end = Math.min(start + chunkSize, cleaned.length);

    if (end < cleaned.length) {
      // Prefer paragraph, then sentence, then whitespace boundary
      const windowSlice = cleaned.slice(start, end);
      const minBoundary = Math.floor(chunkSize * 0.45);
      const paraIdx = windowSlice.lastIndexOf('\n\n');
      const lineIdx = windowSlice.lastIndexOf('\n');
      const sentenceIdx = Math.max(
        windowSlice.lastIndexOf('. '),
        windowSlice.lastIndexOf('? '),
        windowSlice.lastIndexOf('! ')
      );
      const spaceIdx = windowSlice.lastIndexOf(' ');

      if (paraIdx >= minBoundary) {
        end = start + paraIdx;
      } else if (sentenceIdx >= minBoundary) {
        end = start + sentenceIdx + 1;
      } else if (lineIdx >= minBoundary) {
        end = start + lineIdx;
      } else if (spaceIdx >= minBoundary) {
        end = start + spaceIdx;
      }
    }

    const piece = cleaned.slice(start, end).trim();
    if (piece.length > 0) {
      results.push(piece);
    }

    if (end >= cleaned.length) {
      break;
    }

    const nextStart = Math.max(start + 1, end - chunkOverlap);
    // Snap overlap start forward to whitespace so we don't start mid-word
    if (nextStart > start && nextStart < cleaned.length) {
      const spaceAhead = cleaned.indexOf(' ', nextStart);
      if (spaceAhead !== -1 && spaceAhead < end) {
        start = spaceAhead + 1;
        continue;
      }
    }
    start = nextStart;
  }

  return results;
}

export function chunkExtractedPages(params: {
  userId: string;
  documentId: string;
  versionId: string;
  documentName: string;
  pages: ExtractedPage[];
  options?: ChunkingOptions;
}): DocumentChunk[] {
  const chunkSize = params.options?.chunkSize ?? env.CHUNK_SIZE;
  const chunkOverlap = Math.min(
    params.options?.chunkOverlap ?? env.CHUNK_OVERLAP,
    Math.floor(chunkSize * 0.5)
  );

  const chunks: DocumentChunk[] = [];
  const seenPageHashes = new Set<string>();
  let chunkIndex = 0;

  for (const page of params.pages) {
    if (page.isEmpty || !page.text.trim()) {
      continue;
    }

    const blocks = page.text
      .split(/\n{2,}/)
      .map((b) => b.trim())
      .filter((b) => b.length > 0);

    let proseBuffer = '';

    const flushProseBuffer = () => {
      if (!proseBuffer.trim()) {
        proseBuffer = '';
        return;
      }
      const pieces = splitProseAtBoundaries(proseBuffer, chunkSize, chunkOverlap);
      for (const piece of pieces) {
        const contentHash = hashText(piece);
        const dedupKey = `${page.pageNumber}:${contentHash}`;
        if (seenPageHashes.has(dedupKey)) {
          continue;
        }
        seenPageHashes.add(dedupKey);
        const chunkId = uuidv5(
          `${params.documentId}:${params.versionId}:${page.pageNumber}:${chunkIndex}`,
          CHUNK_UUID_NAMESPACE
        );
        chunks.push({
          chunkId,
          userId: params.userId,
          documentId: params.documentId,
          versionId: params.versionId,
          documentName: params.documentName,
          pageNumber: page.pageNumber,
          chunkIndex,
          text: piece,
          contentHash,
          isTableChunk: false,
        });
        chunkIndex++;
      }
      proseBuffer = '';
    };

    for (const block of blocks) {
      if (isMarkdownTableBlock(block)) {
        flushProseBuffer();
        const tablePieces =
          block.length <= Math.floor(chunkSize * 1.25)
            ? [block]
            : splitLargeTable(block, chunkSize);

        for (const tablePiece of tablePieces) {
          const contentHash = hashText(tablePiece);
          const dedupKey = `${page.pageNumber}:${contentHash}`;
          if (seenPageHashes.has(dedupKey)) {
            continue;
          }
          seenPageHashes.add(dedupKey);
          const chunkId = uuidv5(
            `${params.documentId}:${params.versionId}:${page.pageNumber}:${chunkIndex}`,
            CHUNK_UUID_NAMESPACE
          );
          chunks.push({
            chunkId,
            userId: params.userId,
            documentId: params.documentId,
            versionId: params.versionId,
            documentName: params.documentName,
            pageNumber: page.pageNumber,
            chunkIndex,
            text: tablePiece,
            contentHash,
            isTableChunk: true,
          });
          chunkIndex++;
        }
      } else {
        proseBuffer = proseBuffer ? `${proseBuffer}\n\n${block}` : block;
      }
    }

    flushProseBuffer();
  }

  return chunks;
}
