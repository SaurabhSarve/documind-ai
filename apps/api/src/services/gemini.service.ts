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

export function parseGeminiError(err: unknown, context: string): AppError {
  if (err instanceof AppError) {
    return err;
  }
  const rawMessage = err instanceof Error ? err.message : String(err);
  let extractedMessage = rawMessage;

  const jsonStart = rawMessage.indexOf('{');
  if (jsonStart !== -1) {
    try {
      const parsed = JSON.parse(rawMessage.slice(jsonStart)) as {
        error?: { code?: number; message?: string; status?: string };
      };
      if (parsed.error?.message) {
        extractedMessage = parsed.error.message.split('\n')[0] ?? parsed.error.message;
      }
    } catch {
      // Keep rawMessage when not valid JSON
    }
  }

  const lower = `${rawMessage} ${extractedMessage}`.toLowerCase();
  if (lower.includes('429') || lower.includes('resource_exhausted') || lower.includes('quota')) {
    return new AppError(
      429,
      'RATE_LIMITED',
      'Gemini API rate limit or quota exceeded for the configured model. Please retry shortly or update GEMINI_GENERATION_MODEL in .env.'
    );
  }

  const concise =
    extractedMessage.length > 260 ? `${extractedMessage.slice(0, 257).trim()}...` : extractedMessage;
  return new AppError(502, 'AI_SERVICE_ERROR', `${context}: ${concise}`);
}

async function withRetry<T>(fn: () => Promise<T>, maxRetries = 3): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const lower = msg.toLowerCase();
      const isDailyQuota = lower.includes('perday') || lower.includes('per day');
      const isRetryable =
        !isDailyQuota &&
        (msg.includes('429') ||
          msg.includes('500') ||
          msg.includes('503') ||
          lower.includes('rate') ||
          lower.includes('timeout') ||
          lower.includes('fetch'));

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
      let response;
      try {
        response = await withRetry(async () =>
          ai.models.embedContent({
            model: env.GEMINI_EMBEDDING_MODEL,
            contents: batch.map((item) => item.text),
            config: {
              taskType: 'RETRIEVAL_DOCUMENT',
              outputDimensionality: env.GEMINI_EMBEDDING_DIMENSION,
            },
          })
        );
      } catch (err) {
        throw parseGeminiError(err, 'Gemini embedding failed');
      }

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
    let response;
    try {
      response = await withRetry(async () =>
        ai.models.embedContent({
          model: env.GEMINI_EMBEDDING_MODEL,
          contents: query,
          config: {
            taskType: 'RETRIEVAL_QUERY',
            outputDimensionality: env.GEMINI_EMBEDDING_DIMENSION,
          },
        })
      );
    } catch (err) {
      throw parseGeminiError(err, 'Gemini query embedding failed');
    }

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
      throw parseGeminiError(err, 'Gemini generation failed');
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
