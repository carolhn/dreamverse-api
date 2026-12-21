import { Op } from 'sequelize';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppError } from '../../errors/app-error.js';
import { assertAccountWritable } from '../account-lock.service.js';
import { createDreamImageService } from '../dream-image.service.js';
import type { AiImageResponse } from '../../types/ai.types.js';

const mocks = vi.hoisted(() => {
  const database = {
    transaction: vi.fn(),
  };

  return {
    database,

    Dream: {
      sequelize: database as typeof database | undefined,
      findOne: vi.fn(),
    },

    DreamImage: {
      findOne: vi.fn(),
      findAll: vi.fn(),
      create: vi.fn(),
    },
  };
});

vi.mock('../../models/index.js', () => ({
  Dream: mocks.Dream,
  DreamImage: mocks.DreamImage,
}));

vi.mock('../account-lock.service.js', () => ({
  assertAccountWritable: vi.fn(),
}));

describe('Dream Image Service', () => {
  const userId = 'user-1';
  const anotherUserId = 'user-2';
  const dreamId = 'dream-1';
  const draftId = 'draft-1';

  const createdAt = new Date('2026-01-01T12:00:00.000Z');

  const transaction = {
    LOCK: {
      UPDATE: 'UPDATE',
    },
  };

  const image: AiImageResponse = {
    provider: 'cloudflare',
    model: '@cf/black-forest-labs/flux-1-schnell',
    buffer: Buffer.from('generated-dream-image'),
    mimeType: 'image/jpeg',
  };

  const draft = {
    id: draftId,
    userId,
    image,
    expiresAt: createdAt.getTime() + 1_800_000,
  };

  const dream = {
    id: dreamId,
    userId,
    savedAt: createdAt,
  };

  const storedImage = {
    id: draftId,
    dreamId,
    messageId: null,
    storageKey: `${userId}/${dreamId}/image.jpg`,
    mimeType: image.mimeType,
    provider: image.provider,
    model: image.model,
    createdAt,
    destroy: vi.fn(),
  };

  const expectedImage = {
    id: draftId,
    dreamId,
    messageId: null,
    mimeType: image.mimeType,
    provider: image.provider,
    model: image.model,
    createdAt,
  };

  const storageService = {
    upload: vi.fn(),
    download: vi.fn(),
    remove: vi.fn(),
  };

  const draftService = {
    store: vi.fn(),
    get: vi.fn(),
    discard: vi.fn(),
    discardAll: vi.fn(),
  };

  beforeEach(() => {
    vi.resetAllMocks();

    vi.mocked(assertAccountWritable).mockResolvedValue(undefined);

    mocks.Dream.sequelize = mocks.database;

    mocks.database.transaction.mockImplementation(
      async (callback: (currentTransaction: typeof transaction) => Promise<unknown>) =>
        callback(transaction),
    );

    mocks.Dream.findOne.mockResolvedValue(dream);

    mocks.DreamImage.findOne.mockResolvedValue(null);

    mocks.DreamImage.findAll.mockResolvedValue([storedImage]);

    mocks.DreamImage.create.mockResolvedValue(storedImage);

    draftService.get.mockReturnValue(draft);

    storageService.upload.mockResolvedValue(undefined);
    storageService.download.mockResolvedValue(image.buffer);
    storageService.remove.mockResolvedValue(undefined);

    storedImage.destroy.mockResolvedValue(undefined);
  });

  function createService() {
    return createDreamImageService(storageService, draftService);
  }

  describe('Save dream images', () => {
    it('should save a generated dream image', async () => {
      const service = createService();

      const result = await service.saveImage(userId, dreamId, draftId);

      expect(result).toEqual(expectedImage);

      expect(mocks.database.transaction).toHaveBeenCalledOnce();

      expect(draftService.get).toHaveBeenCalledWith(userId, draftId);

      expect(storageService.upload).toHaveBeenCalledWith(
        expect.stringMatching(/^user-1\/dream-1\/[a-f0-9-]+\.jpg$/),
        image,
      );

      expect(mocks.DreamImage.create).toHaveBeenCalledWith(
        {
          id: draftId,
          dreamId,
          messageId: null,
          storageKey: expect.any(String),
          mimeType: 'image/jpeg',
          provider: image.provider,
          model: image.model,
        },
        {
          transaction,
        },
      );

      expect(draftService.discard).toHaveBeenCalledWith(userId, draftId);
    });

    it('should save PNG images using the correct extension', async () => {
      const pngImage: AiImageResponse = {
        ...image,
        mimeType: 'image/png',
      };

      draftService.get.mockReturnValue({
        ...draft,
        image: pngImage,
      });

      mocks.DreamImage.create.mockResolvedValue({
        ...storedImage,
        mimeType: 'image/png',
      });

      const service = createService();

      const result = await service.saveImage(userId, dreamId, draftId);

      expect(result.mimeType).toBe('image/png');

      expect(storageService.upload).toHaveBeenCalledWith(
        expect.stringMatching(/^user-1\/dream-1\/[a-f0-9-]+\.png$/),
        pngImage,
      );
    });

    it('should use the same storage key for upload and persistence', async () => {
      const service = createService();

      await service.saveImage(userId, dreamId, draftId);

      const storageKey = storageService.upload.mock.calls[0]?.[0];

      expect(storageKey).toBeDefined();

      expect(mocks.DreamImage.create).toHaveBeenCalledWith(
        expect.objectContaining({
          storageKey,
        }),
        {
          transaction,
        },
      );
    });

    it('should verify dream ownership before saving an image', async () => {
      const service = createService();

      await service.saveImage(userId, dreamId, draftId);

      expect(mocks.Dream.findOne).toHaveBeenCalledWith({
        where: {
          id: dreamId,
          userId,
          savedAt: {
            [Op.ne]: null,
          },
        },
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
    });

    it('should not expose the internal storage key', async () => {
      const service = createService();

      const result = await service.saveImage(userId, dreamId, draftId);

      expect(result).not.toHaveProperty('storageKey');
    });

    it('should prevent duplicate image persistence', async () => {
      mocks.DreamImage.findOne.mockResolvedValue(storedImage);

      const service = createService();

      const result = await service.saveImage(userId, dreamId, draftId);

      expect(result).toEqual(expectedImage);

      expect(mocks.DreamImage.findOne).toHaveBeenCalledWith({
        where: {
          id: draftId,
          dreamId,
        },
        transaction,
      });

      expect(draftService.get).not.toHaveBeenCalled();
      expect(storageService.upload).not.toHaveBeenCalled();

      expect(mocks.DreamImage.create).not.toHaveBeenCalled();
    });

    it('should reject images for dreams belonging to another user', async () => {
      mocks.Dream.findOne.mockResolvedValue(null);

      const service = createService();

      await expect(service.saveImage(anotherUserId, dreamId, draftId)).rejects.toMatchObject({
        statusCode: 404,
        code: 'DREAM_NOT_FOUND',
      });

      expect(draftService.get).not.toHaveBeenCalled();
      expect(storageService.upload).not.toHaveBeenCalled();

      expect(mocks.DreamImage.create).not.toHaveBeenCalled();
    });

    it('should reject missing or expired image drafts', async () => {
      draftService.get.mockImplementation(() => {
        throw new AppError('Temporary image not found or expired.', 404, 'IMAGE_DRAFT_NOT_FOUND');
      });

      const service = createService();

      await expect(service.saveImage(userId, dreamId, draftId)).rejects.toMatchObject({
        statusCode: 404,
        code: 'IMAGE_DRAFT_NOT_FOUND',
      });

      expect(storageService.upload).not.toHaveBeenCalled();

      expect(mocks.DreamImage.create).not.toHaveBeenCalled();

      expect(draftService.discard).not.toHaveBeenCalled();
    });
  });

  describe('Persistence failures', () => {
    it('should not persist image metadata when storage upload fails', async () => {
      const error = new AppError('Unable to store the dream image.', 503, 'IMAGE_UPLOAD_FAILED');

      storageService.upload.mockRejectedValue(error);

      const service = createService();

      await expect(service.saveImage(userId, dreamId, draftId)).rejects.toBe(error);

      expect(mocks.DreamImage.create).not.toHaveBeenCalled();

      expect(draftService.discard).not.toHaveBeenCalled();
    });

    it('should remove uploaded files when database persistence fails', async () => {
      const error = new Error('Database persistence failed');

      mocks.DreamImage.create.mockRejectedValue(error);

      const service = createService();

      await expect(service.saveImage(userId, dreamId, draftId)).rejects.toBe(error);

      const storageKey = storageService.upload.mock.calls[0]?.[0];

      expect(storageService.remove).toHaveBeenCalledWith([storageKey]);

      expect(draftService.discard).not.toHaveBeenCalled();
    });

    it('should preserve the original error when cleanup fails', async () => {
      const error = new Error('Database persistence failed');

      mocks.DreamImage.create.mockRejectedValue(error);

      storageService.remove.mockRejectedValue(new Error('Storage cleanup failed'));

      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      try {
        const service = createService();

        await expect(service.saveImage(userId, dreamId, draftId)).rejects.toBe(error);

        expect(consoleSpy).toHaveBeenCalledWith('Failed to clean up an uncommitted dream image.');

        expect(draftService.discard).not.toHaveBeenCalled();
      } finally {
        consoleSpy.mockRestore();
      }
    });

    it('should reject image persistence when the database is not initialized', async () => {
      mocks.Dream.sequelize = undefined;

      const service = createService();

      await expect(service.saveImage(userId, dreamId, draftId)).rejects.toMatchObject({
        statusCode: 500,
        code: 'DATABASE_NOT_INITIALIZED',
      });

      expect(storageService.upload).not.toHaveBeenCalled();
    });
  });

  describe('List dream images', () => {
    it('should list all images associated with a saved dream', async () => {
      const service = createService();

      const result = await service.listImages(userId, dreamId);

      expect(result).toEqual([expectedImage]);

      expect(mocks.DreamImage.findAll).toHaveBeenCalledWith({
        where: {
          dreamId,
        },
        order: [
          ['createdAt', 'ASC'],
          ['id', 'ASC'],
        ],
      });
    });

    it('should return an empty list when the dream has no images', async () => {
      mocks.DreamImage.findAll.mockResolvedValue([]);

      const service = createService();

      await expect(service.listImages(userId, dreamId)).resolves.toEqual([]);
    });

    it('should not expose internal storage keys when listing images', async () => {
      const service = createService();

      const result = await service.listImages(userId, dreamId);

      expect(result[0]).not.toHaveProperty('storageKey');
    });

    it('should prevent users from listing images of another user', async () => {
      mocks.Dream.findOne.mockResolvedValue(null);

      const service = createService();

      await expect(service.listImages(anotherUserId, dreamId)).rejects.toMatchObject({
        statusCode: 404,
        code: 'DREAM_NOT_FOUND',
      });

      expect(mocks.DreamImage.findAll).not.toHaveBeenCalled();
    });
  });

  describe('Retrieve dream images', () => {
    it('should retrieve an image from private storage', async () => {
      mocks.DreamImage.findOne.mockResolvedValue(storedImage);

      const service = createService();

      const result = await service.getImage(userId, dreamId, draftId);

      expect(result).toEqual({
        buffer: image.buffer,
        mimeType: image.mimeType,
      });

      expect(mocks.DreamImage.findOne).toHaveBeenCalledWith({
        where: {
          id: draftId,
          dreamId,
        },
      });

      expect(storageService.download).toHaveBeenCalledWith(storedImage.storageKey);
    });

    it('should reject nonexistent dream images', async () => {
      const service = createService();

      await expect(service.getImage(userId, dreamId, 'nonexistent-image')).rejects.toMatchObject({
        statusCode: 404,
        code: 'DREAM_IMAGE_NOT_FOUND',
      });

      expect(storageService.download).not.toHaveBeenCalled();
    });

    it('should prevent users from retrieving images belonging to another user', async () => {
      mocks.Dream.findOne.mockResolvedValue(null);

      const service = createService();

      await expect(service.getImage(anotherUserId, dreamId, draftId)).rejects.toMatchObject({
        statusCode: 404,
        code: 'DREAM_NOT_FOUND',
      });

      expect(mocks.DreamImage.findOne).not.toHaveBeenCalled();

      expect(storageService.download).not.toHaveBeenCalled();
    });

    it('should propagate storage download failures', async () => {
      mocks.DreamImage.findOne.mockResolvedValue(storedImage);

      const error = new AppError(
        'Unable to retrieve the dream image.',
        503,
        'IMAGE_DOWNLOAD_FAILED',
      );

      storageService.download.mockRejectedValue(error);

      const service = createService();

      await expect(service.getImage(userId, dreamId, draftId)).rejects.toBe(error);
    });
  });

  describe('Delete dream images', () => {
    it('should delete the image from storage and the database', async () => {
      mocks.DreamImage.findOne.mockResolvedValue(storedImage);

      const service = createService();

      await service.deleteImage(userId, dreamId, draftId);

      expect(mocks.database.transaction).toHaveBeenCalledOnce();

      expect(storageService.remove).toHaveBeenCalledWith([storedImage.storageKey]);

      expect(storedImage.destroy).toHaveBeenCalledWith({
        transaction,
      });

      expect(storageService.remove).toHaveBeenCalledBefore(storedImage.destroy);
    });

    it('should reject the deletion of nonexistent images', async () => {
      const service = createService();

      await expect(service.deleteImage(userId, dreamId, 'nonexistent-image')).rejects.toMatchObject(
        {
          statusCode: 404,
          code: 'DREAM_IMAGE_NOT_FOUND',
        },
      );

      expect(storageService.remove).not.toHaveBeenCalled();

      expect(storedImage.destroy).not.toHaveBeenCalled();
    });

    it('should prevent users from deleting images belonging to another user', async () => {
      mocks.Dream.findOne.mockResolvedValue(null);

      const service = createService();

      await expect(service.deleteImage(anotherUserId, dreamId, draftId)).rejects.toMatchObject({
        statusCode: 404,
        code: 'DREAM_NOT_FOUND',
      });

      expect(storageService.remove).not.toHaveBeenCalled();

      expect(storedImage.destroy).not.toHaveBeenCalled();
    });

    it('should preserve database metadata when storage deletion fails', async () => {
      mocks.DreamImage.findOne.mockResolvedValue(storedImage);

      const error = new AppError('Unable to delete dream images.', 503, 'IMAGE_DELETE_FAILED');

      storageService.remove.mockRejectedValue(error);

      const service = createService();

      await expect(service.deleteImage(userId, dreamId, draftId)).rejects.toBe(error);

      expect(storedImage.destroy).not.toHaveBeenCalled();
    });

    it('should reject image deletion when the database is not initialized', async () => {
      mocks.Dream.sequelize = undefined;

      const service = createService();

      await expect(service.deleteImage(userId, dreamId, draftId)).rejects.toMatchObject({
        statusCode: 500,
        code: 'DATABASE_NOT_INITIALIZED',
      });

      expect(storageService.remove).not.toHaveBeenCalled();
    });
  });

  describe('Concurrent account operations', () => {
    it('should acquire the account lock before saving an image', async () => {
      const service = createService();

      await service.saveImage(userId, dreamId, draftId);

      expect(assertAccountWritable).toHaveBeenCalledExactlyOnceWith(userId, transaction);

      expect(assertAccountWritable).toHaveBeenCalledBefore(mocks.Dream.findOne);

      expect(assertAccountWritable).toHaveBeenCalledBefore(storageService.upload);

      expect(assertAccountWritable).toHaveBeenCalledBefore(mocks.DreamImage.create);
    });

    it('should acquire the account lock before deleting an image', async () => {
      mocks.DreamImage.findOne.mockResolvedValue(storedImage);

      const service = createService();

      await service.deleteImage(userId, dreamId, draftId);

      expect(assertAccountWritable).toHaveBeenCalledExactlyOnceWith(userId, transaction);

      expect(assertAccountWritable).toHaveBeenCalledBefore(mocks.Dream.findOne);

      expect(assertAccountWritable).toHaveBeenCalledBefore(storageService.remove);

      expect(assertAccountWritable).toHaveBeenCalledBefore(storedImage.destroy);
    });

    it.each([
      [403, 'ACCOUNT_UNAVAILABLE'],
      [503, 'ACCOUNT_VERIFICATION_UNAVAILABLE'],
    ] as const)(
      'should prevent image persistence when account verification fails with HTTP %s',
      async (statusCode, code) => {
        vi.mocked(assertAccountWritable).mockRejectedValueOnce(
          new AppError('Account verification failed.', statusCode, code),
        );

        const service = createService();

        await expect(service.saveImage(userId, dreamId, draftId)).rejects.toMatchObject({
          statusCode,
          code,
        });

        expect(mocks.Dream.findOne).not.toHaveBeenCalled();
        expect(mocks.DreamImage.findOne).not.toHaveBeenCalled();
        expect(draftService.get).not.toHaveBeenCalled();
        expect(storageService.upload).not.toHaveBeenCalled();
        expect(mocks.DreamImage.create).not.toHaveBeenCalled();
        expect(storageService.remove).not.toHaveBeenCalled();
        expect(draftService.discard).not.toHaveBeenCalled();
      },
    );

    it.each([
      [403, 'ACCOUNT_UNAVAILABLE'],
      [503, 'ACCOUNT_VERIFICATION_UNAVAILABLE'],
    ] as const)(
      'should prevent image deletion when account verification fails with HTTP %s',
      async (statusCode, code) => {
        vi.mocked(assertAccountWritable).mockRejectedValueOnce(
          new AppError('Account verification failed.', statusCode, code),
        );

        const service = createService();

        await expect(service.deleteImage(userId, dreamId, draftId)).rejects.toMatchObject({
          statusCode,
          code,
        });

        expect(mocks.Dream.findOne).not.toHaveBeenCalled();
        expect(mocks.DreamImage.findOne).not.toHaveBeenCalled();
        expect(storageService.remove).not.toHaveBeenCalled();
        expect(storedImage.destroy).not.toHaveBeenCalled();
      },
    );
  });
});
