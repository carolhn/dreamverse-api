import { AppError } from '../errors/app-error.js';
import { dreamIdSchema } from '../schemas/dream-box.schemas.js';
import { withAccountWrite } from '../services/account-lock.service.js';
import { requireAuthUser, validateInput } from './controller.utils.js';
import type { ImageGenerationInput, SaveImageInput } from '../schemas/image.schemas.js';
import type { createDreamImageService } from '../services/dream-image.service.js';
import type { createImageDraftService } from '../services/image-draft.service.js';
import type { createImageService } from '../services/image.service.js';
import type { RequestHandler, Response } from 'express';

type ImageService = ReturnType<typeof createImageService>;
type ImageDraftService = ReturnType<typeof createImageDraftService>;
type DreamImageService = ReturnType<typeof createDreamImageService>;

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
    const { id: userId } = requireAuthUser(req);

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
    const { id: userId } = requireAuthUser(req);

    const draftId = validateInput(dreamIdSchema, req.params.id, 'identifier');

    const draft = draftService.get(userId, draftId);

    sendImage(res, draft.image.buffer, draft.image.mimeType);
  };

  const discardDraft: RequestHandler = (req, res) => {
    const { id: userId } = requireAuthUser(req);

    const draftId = validateInput(dreamIdSchema, req.params.id, 'identifier');

    draftService.discard(userId, draftId);

    res.status(204).end();
  };

  const saveImage: RequestHandler = async (req, res) => {
    const { id: userId } = requireAuthUser(req);

    const dreamId = validateInput(dreamIdSchema, req.params.id, 'identifier');

    const input = req.body as SaveImageInput;

    const image = await dreamImageService.saveImage(userId, dreamId, input.draftId);

    res.status(201).json(image);
  };

  const listImages: RequestHandler = async (req, res) => {
    const { id: userId } = requireAuthUser(req);

    const dreamId = validateInput(dreamIdSchema, req.params.id, 'identifier');

    const images = await dreamImageService.listImages(userId, dreamId);

    res.status(200).json({ images });
  };

  const getImage: RequestHandler = async (req, res) => {
    const { id: userId } = requireAuthUser(req);

    const dreamId = validateInput(dreamIdSchema, req.params.id, 'identifier');

    const imageId = validateInput(dreamIdSchema, req.params.imageId, 'identifier');

    const image = await dreamImageService.getImage(userId, dreamId, imageId);

    sendImage(res, image.buffer, image.mimeType);
  };

  const deleteImage: RequestHandler = async (req, res) => {
    const { id: userId } = requireAuthUser(req);

    const dreamId = validateInput(dreamIdSchema, req.params.id, 'identifier');

    const imageId = validateInput(dreamIdSchema, req.params.imageId, 'identifier');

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
