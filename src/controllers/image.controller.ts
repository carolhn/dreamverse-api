import { ValidationError } from 'yup';
import { AppError } from '../errors/app-error.js';
import { dreamIdSchema } from '../schemas/dream-box.schemas.js';
import { withAccountWrite } from '../services/account-lock.service.js';
import type { ImageGenerationInput, SaveImageInput } from '../schemas/image.schemas.js';
import type { createDreamImageService } from '../services/dream-image.service.js';
import type { createImageDraftService } from '../services/image-draft.service.js';
import type { createImageService } from '../services/image.service.js';
import type { Request, RequestHandler, Response } from 'express';

type ImageService = ReturnType<typeof createImageService>;
type ImageDraftService = ReturnType<typeof createImageDraftService>;
type DreamImageService = ReturnType<typeof createDreamImageService>;

function requireUserId(req: Request): string {
  if (!req.authUser) {
    throw new AppError('Authentication is required.', 401, 'UNAUTHORIZED');
  }

  return req.authUser.id;
}

function validateId(value: unknown): string {
  try {
    return dreamIdSchema.validateSync(value, {
      strict: true,
    });
  } catch (error) {
    if (error instanceof ValidationError) {
      throw new AppError('Invalid request parameters.', 400, 'VALIDATION_ERROR');
    }

    throw error;
  }
}

function sendImage(res: Response, buffer: Buffer, mimeType: string): void {
  if (mimeType !== 'image/jpeg' && mimeType !== 'image/png') {
    throw new AppError('Invalid image format.', 502, 'INVALID_IMAGE_RESPONSE');
  }

  res
    .status(200)
    .set('Content-Type', mimeType)
    .set('Cache-Control', 'no-store')
    .set('X-Content-Type-Options', 'nosniff')
    .send(buffer);
}

export function createImageController(
  imageService: ImageService,
  draftService: ImageDraftService,
  dreamImageService: DreamImageService,
) {
  const generate: RequestHandler = async (req, res) => {
    const userId = requireUserId(req);
    const input = req.body as ImageGenerationInput;

    const image = await imageService.generate(input);

    const draft = await withAccountWrite(userId, () => draftService.store(userId, image));

    res.status(201).json({
      id: draft.id,
      mimeType: draft.image.mimeType,
      expiresAt: new Date(draft.expiresAt).toISOString(),
    });
  };

  const getDraft: RequestHandler = (req, res) => {
    const userId = requireUserId(req);
    const draftId = validateId(req.params.id);

    const draft = draftService.get(userId, draftId);

    sendImage(res, draft.image.buffer, draft.image.mimeType);
  };

  const discardDraft: RequestHandler = (req, res) => {
    const userId = requireUserId(req);
    const draftId = validateId(req.params.id);

    draftService.discard(userId, draftId);

    res.status(204).end();
  };

  const saveImage: RequestHandler = async (req, res) => {
    const userId = requireUserId(req);
    const dreamId = validateId(req.params.id);
    const input = req.body as SaveImageInput;

    const image = await dreamImageService.saveImage(userId, dreamId, input.draftId);

    res.status(201).json(image);
  };

  const listImages: RequestHandler = async (req, res) => {
    const userId = requireUserId(req);
    const dreamId = validateId(req.params.id);

    const images = await dreamImageService.listImages(userId, dreamId);

    res.status(200).json({ images });
  };

  const getImage: RequestHandler = async (req, res) => {
    const userId = requireUserId(req);
    const dreamId = validateId(req.params.id);
    const imageId = validateId(req.params.imageId);

    const image = await dreamImageService.getImage(userId, dreamId, imageId);

    sendImage(res, image.buffer, image.mimeType);
  };

  const deleteImage: RequestHandler = async (req, res) => {
    const userId = requireUserId(req);
    const dreamId = validateId(req.params.id);
    const imageId = validateId(req.params.imageId);

    await dreamImageService.deleteImage(userId, dreamId, imageId);

    res.status(204).end();
  };

  return {
    generate,
    getDraft,
    discardDraft,
    saveImage,
    listImages,
    getImage,
    deleteImage,
  };
}
