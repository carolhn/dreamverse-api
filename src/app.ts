import express from 'express';
import { errorHandler } from './middlewares/error-handler.js';
import { notFound } from './middlewares/not-found.js';
import { authRouter } from './routes/auth.routes.js';
import { createDreamRouter } from './routes/dream.routes.js';
import type { createAiService } from './services/ai.service.js';
import { createDreamService } from './services/dream.service.js';

type AiService = ReturnType<typeof createAiService>;

export function createApp(aiService: AiService) {
  const app = express();

  const dreamService = createDreamService(aiService);

  app.use(express.json());

  app.use('/auth', authRouter);
  app.use('/dreams', createDreamRouter(dreamService));

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
