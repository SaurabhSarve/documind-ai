import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import { z } from 'zod';

// Load root .env when running inside apps/api or monorepo root
dotenv.config({ path: path.resolve(process.cwd(), '.env') });
dotenv.config({ path: path.resolve(process.cwd(), '../../.env') });

const defaultUploadDir = fs.existsSync(path.resolve(process.cwd(), 'apps/api'))
  ? path.resolve(process.cwd(), 'uploads')
  : path.resolve(process.cwd(), '../../uploads');

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  FRONTEND_URL: z.string().default('http://localhost:3000'),
  BACKEND_URL: z.string().default('http://localhost:4000'),

  MONGODB_URI: z.string().default('mongodb://localhost:27017/documind-ai'),

  QDRANT_URL: z.string().default('http://localhost:6333'),
  QDRANT_API_KEY: z.string().optional().default(''),
  QDRANT_COLLECTION: z.string().default('documind_chunks'),

  GEMINI_API_KEY: z.string().optional().default(''),
  GEMINI_EMBEDDING_MODEL: z.string().default('gemini-embedding-001'),
  GEMINI_EMBEDDING_DIMENSION: z.coerce.number().int().positive().default(768),
  GEMINI_GENERATION_MODEL: z.string().default('gemini-3.5-flash-lite'),

  JWT_SECRET: z
    .string()
    .default(
      process.env.NODE_ENV === 'production'
        ? ''
        : 'documind-dev-jwt-secret-change-in-production-32chars'
    ),
  JWT_EXPIRES_IN: z.string().default('7d'),
  COOKIE_NAME: z.string().default('documind_token'),
  COOKIE_SETTINGS: z.string().default('httpOnly=true;sameSite=lax;secure=false;path=/'),

  STORAGE_PROVIDER: z.enum(['local', 's3']).default('local'),
  UPLOAD_DIRECTORY: z.string().default(defaultUploadDir),
  MAX_UPLOAD_SIZE: z.coerce.number().int().positive().default(26214400),

  CHUNK_SIZE: z.coerce.number().int().min(200).max(8000).default(1000),
  CHUNK_OVERLAP: z.coerce.number().int().min(0).max(2000).default(200),
  ENABLE_OCR: z
    .string()
    .optional()
    .default('true')
    .transform((v) => v.toLowerCase() === 'true'),

  RAG_TOP_K: z.coerce.number().int().min(1).max(30).default(8),
  RAG_SIMILARITY_THRESHOLD: z.coerce.number().min(0).max(1).default(0.35),
});

const parsed = envSchema.parse(process.env);

if (parsed.NODE_ENV === 'production' && parsed.JWT_SECRET.length < 32) {
  throw new Error('JWT_SECRET must be at least 32 characters in production.');
}

if (parsed.CHUNK_OVERLAP >= parsed.CHUNK_SIZE) {
  throw new Error('CHUNK_OVERLAP must be strictly less than CHUNK_SIZE.');
}

export interface CookieConfig {
  httpOnly: boolean;
  sameSite: 'lax' | 'strict' | 'none';
  secure: boolean;
  path: string;
}

function parseCookieSettings(raw: string, isProd: boolean): CookieConfig {
  const map = new Map<string, string>();
  for (const part of raw.split(';')) {
    const [k, v] = part.split('=').map((s) => s.trim());
    if (k && v) {
      map.set(k.toLowerCase(), v.toLowerCase());
    }
  }
  const sameSiteVal = map.get('samesite');
  const sameSite: 'lax' | 'strict' | 'none' =
    sameSiteVal === 'strict' || sameSiteVal === 'none' ? sameSiteVal : 'lax';

  return {
    httpOnly: map.get('httponly') !== 'false',
    sameSite,
    secure: isProd ? true : map.get('secure') === 'true',
    path: map.get('path') || '/',
  };
}

export function isGeminiConfigured(apiKey: string = parsed.GEMINI_API_KEY): boolean {
  const trimmed = apiKey.trim();
  return trimmed.length > 0 && trimmed !== 'your_gemini_api_key_here';
}

export const env = {
  ...parsed,
  UPLOAD_DIRECTORY: path.resolve(parsed.UPLOAD_DIRECTORY),
  COOKIE_OPTIONS: parseCookieSettings(parsed.COOKIE_SETTINGS, parsed.NODE_ENV === 'production'),
};
