import express from 'express';
import { errorHandler } from './middlewares/error-handler.js';
import { notFound } from './middlewares/not-found.js';
import { authRouter } from './routes/auth.routes.js';
import { createDreamRouter } from './routes/dream.routes.js';
import { createDreamService } from './services/dream.service.js';
import type { ImageServices } from './routes/dream.routes.js';
import type { createAiService } from './services/ai.service.js';
import type { createTranscriptionService } from './services/transcription.service.js';
import type { RequestHandler } from 'express';

type AiService = ReturnType<typeof createAiService>;
type TranscriptionService = ReturnType<typeof createTranscriptionService>;

export function createApp(
  aiService: AiService,
  transcriptionService: TranscriptionService,
  audioUpload: RequestHandler,
  imageServices: ImageServices,
) {
  const app = express();

  const dreamService = createDreamService(aiService);

  app.use(express.json());

  app.use('/auth', authRouter);

  app.use(
    '/dreams',
    createDreamRouter(dreamService, transcriptionService, audioUpload, imageServices),
  );

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
