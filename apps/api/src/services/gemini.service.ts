import { GoogleGenAI } from '@google/genai';
import { env, isGeminiConfigured } from '../config/env';
import { AppError } from '../utils/AppError';

export interface GeminiProvider {
  embedDocuments(items: Array<{ text: string; title?: string }>): Promise<number[][]>;
  embedQuery(query: string): Promise<number[]>;
  generateAnswer(params: { systemInstruction: string; prompt: string }): Promise<string>;
}

export function normalizeVector(vector: number[]): number[] {
  const norm = Math.sqrt(vector.reduce((sum, val) => sum + val * val, 0));
  if (norm === 0) {
    return vector;
  }
  return vector.map((val) => val / norm);
}

async function withRetry<T>(fn: () => Promise<T>, maxRetries = 3): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isRetryable =
        msg.includes('429') ||
        msg.includes('500') ||
        msg.includes('503') ||
        msg.toLowerCase().includes('rate') ||
        msg.toLowerCase().includes('timeout') ||
        msg.toLowerCase().includes('fetch');

      if (!isRetryable || attempt === maxRetries) {
        break;
      }

      const delayMs = 400 * Math.pow(2, attempt) + Math.floor(Math.random() * 150);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastError;
}

class GoogleGeminiProvider implements GeminiProvider {
  private client: GoogleGenAI | null = null;

  private getClient(): GoogleGenAI {
    if (!isGeminiConfigured()) {
      throw new AppError(
        503,
        'AI_NOT_CONFIGURED',
        'GEMINI_API_KEY is not configured. Please add a valid Gemini API key in .env to enable embeddings and AI answers.'
      );
    }
    if (!this.client) {
      this.client = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
    }
    return this.client;
  }

  async embedDocuments(items: Array<{ text: string; title?: string }>): Promise<number[][]> {
    if (items.length === 0) {
      return [];
    }
    const ai = this.getClient();
    const results: number[][] = [];
    const batchSize = 20;

    for (let i = 0; i < items.length; i += batchSize) {
      const batch = items.slice(i, i + batchSize);
      const response = await withRetry(async () =>
        ai.models.embedContent({
          model: env.GEMINI_EMBEDDING_MODEL,
          contents: batch.map((item) => item.text),
          config: {
            taskType: 'RETRIEVAL_DOCUMENT',
            outputDimensionality: env.GEMINI_EMBEDDING_DIMENSION,
          },
        })
      );

      const embeddings = response.embeddings ?? [];
      if (embeddings.length !== batch.length) {
        throw new AppError(
          502,
          'AI_SERVICE_ERROR',
          `Gemini embedding response mismatch: expected ${batch.length}, got ${embeddings.length}.`
        );
      }

      for (const emb of embeddings) {
        if (!emb.values || emb.values.length === 0) {
          throw new AppError(502, 'AI_SERVICE_ERROR', 'Gemini returned an empty embedding vector.');
        }
        results.push(normalizeVector(emb.values));
      }
    }

    return results;
  }

  async embedQuery(query: string): Promise<number[]> {
    const ai = this.getClient();
    const response = await withRetry(async () =>
      ai.models.embedContent({
        model: env.GEMINI_EMBEDDING_MODEL,
        contents: query,
        config: {
          taskType: 'RETRIEVAL_QUERY',
          outputDimensionality: env.GEMINI_EMBEDDING_DIMENSION,
        },
      })
    );

    const values = response.embeddings?.[0]?.values;
    if (!values || values.length === 0) {
      throw new AppError(502, 'AI_SERVICE_ERROR', 'Gemini returned an empty query embedding.');
    }

    return normalizeVector(values);
  }

  async generateAnswer(params: { systemInstruction: string; prompt: string }): Promise<string> {
    const ai = this.getClient();
    try {
      const response = await withRetry(async () =>
        ai.models.generateContent({
          model: env.GEMINI_GENERATION_MODEL,
          contents: params.prompt,
          config: {
            systemInstruction: params.systemInstruction,
            temperature: 0.1,
          },
        })
      );

      const text = response.text?.trim();
      if (!text) {
        throw new AppError(502, 'AI_SERVICE_ERROR', 'Gemini returned an empty response.');
      }
      return text;
    } catch (err) {
      if (err instanceof AppError) {
        throw err;
      }
      throw new AppError(
        502,
        'AI_SERVICE_ERROR',
        `Gemini generation failed: ${err instanceof Error ? err.message : 'Unknown AI error'}`
      );
    }
  }
}

let geminiProvider: GeminiProvider = new GoogleGeminiProvider();

export function getGeminiProvider(): GeminiProvider {
  return geminiProvider;
}

export function setGeminiProvider(provider: GeminiProvider): void {
  geminiProvider = provider;
}

export function resetGeminiProvider(): void {
  geminiProvider = new GoogleGeminiProvider();
}
