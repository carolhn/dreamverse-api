import express from 'express';

import { errorHandler } from './shared/middlewares/error-handler.js';
import { notFound } from './shared/middlewares/not-found.js';

export function createApp() {
  const app = express();

  app.use(express.json());

  app.get('/', (_req, res) => {
    res.status(200).json({
      message: 'Welcome to DreamVerse API',
    });
  });

  app.get('/health', (_req, res) => {
    res.status(200).json({
      status: 'ok',
    });
  });

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
