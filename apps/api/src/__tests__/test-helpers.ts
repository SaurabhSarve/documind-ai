import { PDFDocument, StandardFonts } from 'pdf-lib';
import { GeminiProvider, normalizeVector } from '../services/gemini.service';

/**
 * Deterministic bag-of-words projection embedding provider for offline/deterministic tests.
 * Produces real semantic overlap (similar words -> high cosine similarity) without calling external APIs.
 */
const STOP_WORDS = new Set([
  'the', 'is', 'are', 'was', 'were', 'what', 'when', 'where', 'which', 'who',
  'how', 'why', 'do', 'does', 'did', 'of', 'in', 'on', 'at', 'to', 'for',
  'with', 'and', 'or', 'an', 'be', 'by', 'as', 'it', 'this', 'that',
]);

export class DeterministicTestGeminiProvider implements GeminiProvider {
  private readonly dims = 256;

  private embedText(text: string): number[] {
    const vec = new Array<number>(this.dims).fill(0);
    const tokens = text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));

    for (const token of tokens) {
      let hash = 2166136261;
      for (let i = 0; i < token.length; i++) {
        hash ^= token.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
      }
      const idx = Math.abs(hash) % this.dims;
      vec[idx] = (vec[idx] ?? 0) + 1;
    }

    return normalizeVector(vec);
  }

  async embedDocuments(items: Array<{ text: string }>): Promise<number[][]> {
    return items.map((item) => this.embedText(item.text));
  }

  async embedQuery(query: string): Promise<number[]> {
    return this.embedText(query);
  }

  async generateAnswer(params: { systemInstruction: string; prompt: string }): Promise<string> {
    // Parse chunk blocks from prompt so tests exercise real prompt-grounded citation output
    const chunkRegex = /<document_chunk id="([^"]+)" document_id="([^"]+)" document_name="([^"]+)" page="(\d+)">\s*([\s\S]*?)\s*<\/document_chunk>/g;
    const matches = Array.from(params.prompt.matchAll(chunkRegex));

    if (matches.length === 0) {
      return 'I could not find supporting evidence in your uploaded documents.';
    }

    const first = matches[0]!;
    const snippet = first[5]!.split('\n')[0]?.slice(0, 140) ?? '';
    return `Based on the uploaded document evidence, ${snippet} [${first[1]}]`;
  }
}

export async function buildPdfBuffer(pagesText: string[]): Promise<Buffer> {
  const pdfDoc = await PDFDocument.create();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);

  for (const text of pagesText) {
    const page = pdfDoc.addPage([600, 800]);
    const lines = text.split('\n');
    let y = 740;
    for (const line of lines) {
      page.drawText(line, { x: 50, y, size: 11, font });
      y -= 20;
    }
  }

  const bytes = await pdfDoc.save();
  return Buffer.from(bytes);
}
