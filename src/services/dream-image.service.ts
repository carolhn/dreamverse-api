import { randomUUID } from 'node:crypto';
import { Op } from 'sequelize';
import { AppError } from '../errors/app-error.js';
import { Dream, DreamImage } from '../models/index.js';
import { assertAccountWritable } from './account-lock.service.js';
import type { createImageDraftService } from './image-draft.service.js';
import type { createStorageService } from './storage.service.js';
import type { Transaction } from 'sequelize';

type ImageDraftService = ReturnType<typeof createImageDraftService>;
type StorageService = Pick<
  ReturnType<typeof createStorageService>,
  'upload' | 'download' | 'remove'
>;

function getDatabase() {
  const database = Dream.sequelize;

  if (!database) {
    throw new AppError('Database is not initialized.', 500, 'DATABASE_NOT_INITIALIZED');
  }

  return database;
}

async function requireOwnedDream(
  userId: string,
  dreamId: string,
  transaction?: Transaction,
): Promise<void> {
  const dream = await Dream.findOne({
    where: {
      id: dreamId,
      userId,
      savedAt: {
        [Op.ne]: null,
      },
    },
    ...(transaction
      ? {
          transaction,
          lock: transaction.LOCK.UPDATE,
        }
      : {}),
  });

  if (!dream) {
    throw new AppError('Dream not found.', 404, 'DREAM_NOT_FOUND');
  }
}

async function requireImage(
  dreamId: string,
  imageId: string,
  transaction?: Transaction,
): Promise<DreamImage> {
  const image = await DreamImage.findOne({
    where: {
      id: imageId,
      dreamId,
    },
    ...(transaction ? { transaction } : {}),
  });

  if (!image) {
    throw new AppError('Dream image not found.', 404, 'DREAM_IMAGE_NOT_FOUND');
  }

  return image;
}

function formatImage(image: DreamImage) {
  return {
    id: image.id,
    dreamId: image.dreamId,
    messageId: image.messageId,
    mimeType: image.mimeType,
    provider: image.provider,
    model: image.model,
    createdAt: image.createdAt,
  };
}

export function createDreamImageService(
  storageService: StorageService,
  draftService: ImageDraftService,
) {
  async function saveImage(userId: string, dreamId: string, draftId: string) {
    const database = getDatabase();

    let storageKey: string | undefined;

    try {
      const result = await database.transaction(async (transaction) => {
        await assertAccountWritable(userId, transaction);

        await requireOwnedDream(userId, dreamId, transaction);

        const existingImage = await DreamImage.findOne({
          where: {
            id: draftId,
            dreamId,
          },
          transaction,
        });

        if (existingImage) {
          return formatImage(existingImage);
        }

        const draft = draftService.get(userId, draftId);

        const extension = draft.image.mimeType === 'image/png' ? 'png' : 'jpg';

        const key = `${userId}/${dreamId}/${randomUUID()}.${extension}`;

        storageKey = key;

        await storageService.upload(key, draft.image);

        const image = await DreamImage.create(
          {
            id: draft.id,
            dreamId,
            messageId: null,
            storageKey: key,
            mimeType: draft.image.mimeType,
            provider: draft.image.provider,
            model: draft.image.model,
          },
          { transaction },
        );

        return formatImage(image);
      });

      draftService.discard(userId, draftId);

      return result;
    } catch (error) {
      if (storageKey) {
        try {
          await storageService.remove([storageKey]);
        } catch {
          console.error('Failed to clean up an uncommitted dream image.');
        }
      }

      throw error;
    }
  }

  async function listImages(userId: string, dreamId: string) {
    await requireOwnedDream(userId, dreamId);

    const images = await DreamImage.findAll({
      where: {
        dreamId,
      },
      order: [
        ['createdAt', 'ASC'],
        ['id', 'ASC'],
      ],
    });

    return images.map(formatImage);
  }

  async function getImage(userId: string, dreamId: string, imageId: string) {
    await requireOwnedDream(userId, dreamId);

    const image = await requireImage(dreamId, imageId);

    const buffer = await storageService.download(image.storageKey);

    return {
      buffer,
      mimeType: image.mimeType,
    };
  }

  async function deleteImage(userId: string, dreamId: string, imageId: string): Promise<void> {
    const database = getDatabase();

    await database.transaction(async (transaction) => {
      await assertAccountWritable(userId, transaction);

      await requireOwnedDream(userId, dreamId, transaction);

      const image = await requireImage(dreamId, imageId, transaction);

      await storageService.remove([image.storageKey]);

      await image.destroy({ transaction });
    });
  }

  return {
    saveImage,
    listImages,
    getImage,
    deleteImage,
  };
}
