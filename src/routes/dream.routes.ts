import { Router, type RequestHandler } from 'express';
import { createDreamController } from '../controllers/dream.controller.js';
import { createTranscriptionController } from '../controllers/transcription.controller.js';
import { authenticate } from '../middlewares/auth.middleware.js';
import { validateRequest } from '../middlewares/validate-request.js';
import { dreamConversationSchema, interpretDreamSchema } from '../schemas/dream.schemas.js';
import type { createDreamService } from '../services/dream.service.js';
import type { createTranscriptionService } from '../services/transcription.service.js';

type DreamService = ReturnType<typeof createDreamService>;
type TranscriptionService = ReturnType<typeof createTranscriptionService>;

export function createDreamRouter(
  dreamService: DreamService,
  transcriptionService: TranscriptionService,
  audioUpload: RequestHandler,
) {
  const router = Router();

  const dreamController = createDreamController(dreamService);

  const transcriptionController = createTranscriptionController(transcriptionService);

  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');

    next();
  });

  router.post(
    '/interpret',
    authenticate,
    validateRequest(interpretDreamSchema),
    dreamController.interpret,
  );

  router.post('/transcribe', authenticate, audioUpload, transcriptionController.transcribe);

  router.post(
    '/converse',
    authenticate,
    validateRequest(dreamConversationSchema),
    dreamController.converse,
  );

  return router;
}
