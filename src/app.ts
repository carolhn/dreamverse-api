import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { errorHandler } from './middlewares/error-handler.js';
import { notFound } from './middlewares/not-found.js';
import { createAuthRouter } from './routes/auth.routes.js';
import { createDreamRouter } from './routes/dream.routes.js';
import { createDreamService } from './services/dream.service.js';
import type { SecurityEnv } from './config/env.js';
import type { ImageServices } from './routes/dream.routes.js';
import type { createAccountDeletionService } from './services/account-deletion.service.js';
import type { createAiService } from './services/ai.service.js';
import type { createTranscriptionService } from './services/transcription.service.js';
import type { RequestHandler } from 'express';

type AiService = ReturnType<typeof createAiService>;
type TranscriptionService = ReturnType<typeof createTranscriptionService>;
type AccountDeletionService = ReturnType<typeof createAccountDeletionService>;

export function createApp(
  aiService: AiService,
  transcriptionService: TranscriptionService,
  audioUpload: RequestHandler,
  imageServices: ImageServices,
  securityEnv: SecurityEnv,
  accountDeletionService: AccountDeletionService,
) {
  const app = express();

  const dreamService = createDreamService(aiService);

  const allowedOrigins = securityEnv.CORS_ALLOWED_ORIGINS.split(',').map((origin) => origin.trim());

  app.disable('x-powered-by');

  app.use(helmet());

  app.use(
    cors({
      origin: allowedOrigins,
      methods: ['GET', 'HEAD', 'POST', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
      credentials: false,
    }),
  );

  app.use(express.json());

  app.use('/auth', createAuthRouter(securityEnv, accountDeletionService));

  app.use(
    '/dreams',
    createDreamRouter(dreamService, transcriptionService, audioUpload, imageServices, securityEnv),
  );

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
