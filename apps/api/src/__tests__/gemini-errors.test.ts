import { describe, expect, it } from 'vitest';
import { parseGeminiError } from '../services/gemini.service';

describe('Gemini Error Mapping', () => {
  it('maps 429 RESOURCE_EXHAUSTED JSON errors to clean 429 RATE_LIMITED AppError without raw JSON', () => {
    const raw = new Error(
      '{"error":{"code":429,"message":"You exceeded your current quota, limit: 20, model: gemini-4-hydrogen","status":"RESOURCE_EXHAUSTED"}}'
    );
    const mapped = parseGeminiError(raw, 'Gemini generation failed');
    expect(mapped.statusCode).toBe(429);
    expect(mapped.code).toBe('RATE_LIMITED');
    expect(mapped.message).not.toContain('{"error"');
    expect(mapped.message).toContain('rate limit or quota exceeded');
  });

  it('extracts concise message from non-429 JSON error payloads', () => {
    const raw = new Error(
      'Got error: {"error":{"code":503,"message":"Model overloaded temporarily","status":"UNAVAILABLE"}}'
    );
    const mapped = parseGeminiError(raw, 'Gemini generation failed');
    expect(mapped.statusCode).toBe(502);
    expect(mapped.code).toBe('AI_SERVICE_ERROR');
    expect(mapped.message).toBe('Gemini generation failed: Model overloaded temporarily');
  });
});
