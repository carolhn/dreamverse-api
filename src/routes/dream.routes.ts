import { Router } from 'express';
import * as dreamBoxController from '../controllers/dream-box.controller.js';
import { createDreamController } from '../controllers/dream.controller.js';
import { createImageController } from '../controllers/image.controller.js';
import { createTranscriptionController } from '../controllers/transcription.controller.js';
import { authenticate } from '../middlewares/auth.middleware.js';
import { createAiRateLimit } from '../middlewares/rate-limit.middleware.js';
import { validateRequest } from '../middlewares/validate-request.js';
import { saveDreamSchema } from '../schemas/dream-box.schemas.js';
import { dreamConversationSchema, interpretDreamSchema } from '../schemas/dream.schemas.js';
import { imageGenerationSchema, saveImageSchema } from '../schemas/image.schemas.js';
import type { SecurityEnv } from '../config/env.js';
import type { createDreamImageService } from '../services/dream-image.service.js';
import type { createDreamService } from '../services/dream.service.js';
import type { createImageDraftService } from '../services/image-draft.service.js';
import type { createImageService } from '../services/image.service.js';
import type { createTranscriptionService } from '../services/transcription.service.js';
import type { RequestHandler } from 'express';

type DreamService = ReturnType<typeof createDreamService>;
type TranscriptionService = ReturnType<typeof createTranscriptionService>;

export interface ImageServices {
  imageService: ReturnType<typeof createImageService>;
  draftService: ReturnType<typeof createImageDraftService>;
  dreamImageService: ReturnType<typeof createDreamImageService>;
}

export function createDreamRouter(
  dreamService: DreamService,
  transcriptionService: TranscriptionService,
  audioUpload: RequestHandler,
  imageServices: ImageServices,
  securityEnv: SecurityEnv,
) {
  const router = Router();

  const aiRateLimit = createAiRateLimit(securityEnv);
  const dreamController = createDreamController(dreamService);
  const transcriptionController = createTranscriptionController(transcriptionService);

  const imageController = createImageController(
    imageServices.imageService,
    imageServices.draftService,
    imageServices.dreamImageService,
  );

  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');

    next();
  });

  router.post(
    '/interpret',
    authenticate,
    aiRateLimit,
    validateRequest(interpretDreamSchema),
    dreamController.interpret,
  );

  router.post(
    '/transcribe',
    authenticate,
    aiRateLimit,
    audioUpload,
    transcriptionController.transcribe,
  );

  router.post(
    '/converse',
    authenticate,
    aiRateLimit,
    validateRequest(dreamConversationSchema),
    dreamController.converse,
  );

  router.post(
    '/images/generate',
    authenticate,
    aiRateLimit,
    validateRequest(imageGenerationSchema),
    imageController.generate,
  );

  router.get('/images/drafts/:id', authenticate, imageController.getDraft);
  router.delete('/images/drafts/:id', authenticate, imageController.discardDraft);
  router.post('/', authenticate, validateRequest(saveDreamSchema), dreamBoxController.saveDream);
  router.get('/', authenticate, dreamBoxController.listDreams);
  router.get('/:id', authenticate, dreamBoxController.getDream);
  router.delete('/:id', authenticate, dreamBoxController.deleteDream);
  router.post(
    '/:id/images',
    authenticate,
    validateRequest(saveImageSchema),
    imageController.saveImage,
  );
  router.get('/:id/images', authenticate, imageController.listImages);
  router.get('/:id/images/:imageId', authenticate, imageController.getImage);
  router.delete('/:id/images/:imageId', authenticate, imageController.deleteImage);

  return router;
}
