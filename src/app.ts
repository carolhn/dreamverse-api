import express from 'express';

import { authRouter } from './modules/auth/auth.routes.js';
import { errorHandler } from './shared/middlewares/error-handler.js';
import { notFound } from './shared/middlewares/not-found.js';

export function createApp() {
  const app = express();

  app.use(express.json());

  app.use('/auth', authRouter);

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
