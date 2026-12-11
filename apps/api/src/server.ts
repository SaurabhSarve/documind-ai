import { createApp } from './app';
import { connectDatabase, disconnectDatabase } from './config/database';
import { env, isGeminiConfigured } from './config/env';

async function bootstrap(): Promise<void> {
  await connectDatabase();
  console.log('Connected to MongoDB');

  if (!isGeminiConfigured()) {
    console.warn(
      '[DocuMind AI] GEMINI_API_KEY is not configured. Embedding and RAG answer endpoints require a valid Gemini API key in .env.'
    );
  }

  const app = createApp();
  const server = app.listen(env.PORT, () => {
    console.log(`DocuMind API listening on http://localhost:${env.PORT}`);
  });

  const shutdown = async () => {
    console.log('Shutting down DocuMind API...');
    server.close(async () => {
      await disconnectDatabase();
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

bootstrap().catch((err) => {
  console.error('Failed to start DocuMind API:', err);
  process.exit(1);
});
