import { Router } from 'express';

import { createDreamController } from '../controllers/dream.controller.js';
import { authenticate } from '../middlewares/auth.middleware.js';
import { validateRequest } from '../middlewares/validate-request.js';
import { interpretDreamSchema } from '../schemas/dream.schemas.js';

import type { createDreamService } from '../services/dream.service.js';

type DreamService = ReturnType<typeof createDreamService>;

export function createDreamRouter(dreamService: DreamService) {
  const router = Router();

  const controller = createDreamController(dreamService);

  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');

    next();
  });

  router.post(
    '/interpret',
    authenticate,
    validateRequest(interpretDreamSchema),
    controller.interpret,
  );

  return router;
}
