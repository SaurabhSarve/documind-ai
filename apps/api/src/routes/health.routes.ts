import { Router, Request, Response } from 'express';
import { ApiSuccessResponse, HealthResponseDto } from '@documind/shared';
import { getDatabaseStatus } from '../config/database';
import { env, isGeminiConfigured } from '../config/env';

const router = Router();

async function checkQdrantHealth(): Promise<'connected' | 'disconnected'> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2000);
    const headers: Record<string, string> = {};
    if (env.QDRANT_API_KEY) {
      headers['api-key'] = env.QDRANT_API_KEY;
    }
    const res = await fetch(`${env.QDRANT_URL.replace(/\/$/, '')}/readyz`, {
      headers,
      signal: controller.signal,
    });
    clearTimeout(timer);
    return res.ok ? 'connected' : 'disconnected';
  } catch {
    return 'disconnected';
  }
}

router.get('/', async (_req: Request, res: Response<ApiSuccessResponse<HealthResponseDto>>) => {
  const mongodb = getDatabaseStatus();
  const qdrant = await checkQdrantHealth();
  const geminiConfigured = isGeminiConfigured();

  const status: 'ok' | 'degraded' =
    mongodb === 'connected' && qdrant === 'connected' ? 'ok' : 'degraded';

  res.status(200).json({
    success: true,
    data: {
      status,
      timestamp: new Date().toISOString(),
      services: {
        mongodb,
        qdrant,
        geminiConfigured,
      },
      models: {
        embeddingModel: env.GEMINI_EMBEDDING_MODEL,
        generationModel: env.GEMINI_GENERATION_MODEL,
      },
    },
  });
});

export default router;
