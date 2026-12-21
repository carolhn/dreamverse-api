import { inspect } from 'node:util';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { parseStorageEnv } from '../../config/env.js';
import { createStorageService } from '../storage.service.js';
import type { StorageEnv } from '../../config/env.js';

const mocks = vi.hoisted(() => ({
  createSupabaseAdmin: vi.fn(),
  from: vi.fn(),
  upload: vi.fn(),
  download: vi.fn(),
  remove: vi.fn(),
  list: vi.fn(),
}));

vi.mock('../../config/supabase.js', () => ({
  createSupabaseAdmin: mocks.createSupabaseAdmin,
}));

describe('Storage Service', () => {
  const env: StorageEnv = {
    SUPABASE_URL: 'https://example.supabase.co',
    SUPABASE_SECRET_KEY: 'sb_secret_test_key',
    SUPABASE_STORAGE_BUCKET: 'dreamverse-images',
  };

  const storageKey = 'user-id/dream-id/image.jpg';

  const image = {
    buffer: Buffer.from('dream-image'),
    mimeType: 'image/jpeg' as const,
  };

  beforeEach(() => {
    vi.resetAllMocks();

    mocks.createSupabaseAdmin.mockReturnValue({
      storage: {
        from: mocks.from,
      },
    });

    mocks.from.mockReturnValue({
      upload: mocks.upload,
      download: mocks.download,
      remove: mocks.remove,
      list: mocks.list,
    });
  });

  describe('Initialization', () => {
    it('should initialize the Supabase admin client', () => {
      createStorageService(env);

      expect(mocks.createSupabaseAdmin).toHaveBeenCalledWith(env);
    });

    it('should select the configured storage bucket', () => {
      createStorageService(env);

      expect(mocks.from).toHaveBeenCalledWith('dreamverse-images');
    });
  });

  describe('Upload image', () => {
    it('should upload a JPEG image', async () => {
      mocks.upload.mockResolvedValue({
        data: { path: storageKey },
        error: null,
      });

      const service = createStorageService(env);

      await service.upload(storageKey, image);

      expect(mocks.upload).toHaveBeenCalledWith(storageKey, image.buffer, {
        contentType: 'image/jpeg',
        cacheControl: '0',
        upsert: false,
      });
    });

    it('should upload a PNG image', async () => {
      const pngKey = 'user-id/dream-id/image.png';

      mocks.upload.mockResolvedValue({
        data: { path: pngKey },
        error: null,
      });

      const service = createStorageService(env);

      await service.upload(pngKey, {
        buffer: image.buffer,
        mimeType: 'image/png',
      });

      expect(mocks.upload).toHaveBeenCalledWith(pngKey, image.buffer, {
        contentType: 'image/png',
        cacheControl: '0',
        upsert: false,
      });
    });

    it('should handle storage upload errors', async () => {
      mocks.upload.mockResolvedValue({
        data: null,
        error: { message: 'Upload failed' },
      });

      const service = createStorageService(env);

      await expect(service.upload(storageKey, image)).rejects.toMatchObject({
        statusCode: 503,
        code: 'IMAGE_UPLOAD_FAILED',
      });
    });

    it('should handle unexpected upload failures', async () => {
      mocks.upload.mockRejectedValue(new Error('Connection failed'));

      const service = createStorageService(env);

      await expect(service.upload(storageKey, image)).rejects.toMatchObject({
        statusCode: 503,
        code: 'IMAGE_UPLOAD_FAILED',
      });
    });
  });

  describe('Download image', () => {
    it('should download an image as a Buffer', async () => {
      mocks.download.mockResolvedValue({
        data: new Blob(['dream-image'], {
          type: 'image/jpeg',
        }),
        error: null,
      });

      const service = createStorageService(env);

      const result = await service.download(storageKey);

      expect(mocks.download).toHaveBeenCalledWith(storageKey);
      expect(Buffer.isBuffer(result)).toBe(true);
      expect(result).toEqual(image.buffer);
    });

    it('should handle storage download errors', async () => {
      mocks.download.mockResolvedValue({
        data: null,
        error: { message: 'Download failed' },
      });

      const service = createStorageService(env);

      await expect(service.download(storageKey)).rejects.toMatchObject({
        statusCode: 503,
        code: 'IMAGE_DOWNLOAD_FAILED',
      });
    });

    it('should reject missing image data', async () => {
      mocks.download.mockResolvedValue({
        data: null,
        error: null,
      });

      const service = createStorageService(env);

      await expect(service.download(storageKey)).rejects.toMatchObject({
        statusCode: 503,
        code: 'IMAGE_DOWNLOAD_FAILED',
      });
    });

    it('should handle unexpected download failures', async () => {
      mocks.download.mockRejectedValue(new Error('Connection failed'));

      const service = createStorageService(env);

      await expect(service.download(storageKey)).rejects.toMatchObject({
        statusCode: 503,
        code: 'IMAGE_DOWNLOAD_FAILED',
      });
    });
  });

  describe('Delete images', () => {
    it('should remove an image', async () => {
      mocks.remove.mockResolvedValue({
        data: [],
        error: null,
      });

      const service = createStorageService(env);

      await service.remove([storageKey]);

      expect(mocks.remove).toHaveBeenCalledWith([storageKey]);
    });

    it('should remove multiple images', async () => {
      const storageKeys = [storageKey, 'user-id/dream-id/second-image.png'];

      mocks.remove.mockResolvedValue({
        data: [],
        error: null,
      });

      const service = createStorageService(env);

      await service.remove(storageKeys);

      expect(mocks.remove).toHaveBeenCalledWith(storageKeys);
    });

    it('should skip storage requests when no images are provided', async () => {
      const service = createStorageService(env);

      await service.remove([]);

      expect(mocks.remove).not.toHaveBeenCalled();
    });

    it('should handle storage deletion errors', async () => {
      mocks.remove.mockResolvedValue({
        data: null,
        error: { message: 'Delete failed' },
      });

      const service = createStorageService(env);

      await expect(service.remove([storageKey])).rejects.toMatchObject({
        statusCode: 503,
        code: 'IMAGE_DELETE_FAILED',
      });
    });

    it('should handle unexpected deletion failures', async () => {
      mocks.remove.mockRejectedValue(new Error('Connection failed'));

      const service = createStorageService(env);

      await expect(service.remove([storageKey])).rejects.toMatchObject({
        statusCode: 503,
        code: 'IMAGE_DELETE_FAILED',
      });
    });
  });

  describe('Sensitive data protection', () => {
    it.each([
      ['upload', 'IMAGE_UPLOAD_FAILED'],
      ['download', 'IMAGE_DOWNLOAD_FAILED'],
      ['remove', 'IMAGE_DELETE_FAILED'],
    ] as const)('should not expose sensitive information during %s', async (operation, code) => {
      const secret = 'test-sensitive-storage-key';

      mocks[operation].mockRejectedValueOnce(
        new Error(`Storage operation failed: ${secret}`, {
          cause: {
            apiKey: secret,
          },
        }),
      );

      const service = createStorageService(env);

      const operations = {
        upload: () => service.upload(storageKey, image),
        download: () => service.download(storageKey),
        remove: () => service.remove([storageKey]),
      };

      const error = await operations[operation]().catch((error: unknown) => error);

      expect(error).toBeInstanceOf(Error);

      expect(error).toMatchObject({
        statusCode: 503,
        code,
      });

      expect(error).not.toHaveProperty('cause');

      expect(inspect(error, { depth: null })).not.toContain(secret);
    });
  });

  describe('List user images', () => {
    const userId = '550e8400-e29b-41d4-a716-446655440001';

    const listOptions = {
      limit: 100,
      offset: 0,
      sortBy: {
        column: 'name',
        order: 'asc',
      },
    };

    it('should list images recursively within the user folder', async () => {
      mocks.list
        .mockResolvedValueOnce({
          data: [
            { id: null, name: 'dream-1' },
            { id: null, name: 'dream-2' },
          ],
          error: null,
        })
        .mockResolvedValueOnce({
          data: [{ id: 'image-1', name: 'image-1.jpg' }],
          error: null,
        })
        .mockResolvedValueOnce({
          data: [{ id: 'image-2', name: 'image-2.png' }],
          error: null,
        });

      const service = createStorageService(env);

      await expect(service.listUserImageKeys(userId)).resolves.toEqual([
        `${userId}/dream-1/image-1.jpg`,
        `${userId}/dream-2/image-2.png`,
      ]);

      expect(mocks.list).toHaveBeenCalledTimes(3);
      expect(mocks.list).toHaveBeenNthCalledWith(1, userId, listOptions);
      expect(mocks.list).toHaveBeenNthCalledWith(2, `${userId}/dream-1`, listOptions);
      expect(mocks.list).toHaveBeenNthCalledWith(3, `${userId}/dream-2`, listOptions);
    });

    it('should return an empty list when the user has no images', async () => {
      mocks.list.mockResolvedValue({
        data: [],
        error: null,
      });

      const service = createStorageService(env);

      await expect(service.listUserImageKeys(userId)).resolves.toEqual([]);

      expect(mocks.list).toHaveBeenCalledExactlyOnceWith(userId, listOptions);
    });

    it('should retrieve all pages of storage files', async () => {
      mocks.list
        .mockResolvedValueOnce({
          data: Array.from({ length: 100 }, (_, index) => ({
            id: `image-${index}`,
            name: `image-${index}.jpg`,
          })),
          error: null,
        })
        .mockResolvedValueOnce({
          data: [{ id: 'image-100', name: 'image-100.jpg' }],
          error: null,
        });

      const service = createStorageService(env);

      const result = await service.listUserImageKeys(userId);

      expect(result).toEqual(
        Array.from({ length: 101 }, (_, index) => `${userId}/image-${index}.jpg`),
      );

      expect(mocks.list).toHaveBeenCalledTimes(2);
      expect(mocks.list).toHaveBeenNthCalledWith(1, userId, listOptions);
      expect(mocks.list).toHaveBeenNthCalledWith(2, userId, {
        ...listOptions,
        offset: 100,
      });
    });

    it.each(['', '..', 'invalid-user', '../another-user'])(
      'should reject invalid user identifiers: %s',
      async (invalidUserId) => {
        const service = createStorageService(env);

        await expect(service.listUserImageKeys(invalidUserId)).rejects.toMatchObject({
          statusCode: 400,
          code: 'INVALID_USER_ID',
        });

        expect(mocks.list).not.toHaveBeenCalled();
      },
    );

    it.each(['', '.', '..', '../another-folder', 'invalid\\path'])(
      'should reject invalid storage entries: %s',
      async (name) => {
        mocks.list.mockResolvedValue({
          data: [{ id: 'image-id', name }],
          error: null,
        });

        const service = createStorageService(env);

        await expect(service.listUserImageKeys(userId)).rejects.toMatchObject({
          statusCode: 503,
          code: 'IMAGE_LIST_FAILED',
        });
      },
    );

    it('should handle storage listing errors', async () => {
      mocks.list.mockResolvedValue({
        data: null,
        error: { message: 'Storage listing failed' },
      });

      const service = createStorageService(env);

      await expect(service.listUserImageKeys(userId)).rejects.toMatchObject({
        statusCode: 503,
        code: 'IMAGE_LIST_FAILED',
      });
    });

    it('should handle missing storage listing data', async () => {
      mocks.list.mockResolvedValue({
        data: null,
        error: null,
      });

      const service = createStorageService(env);

      await expect(service.listUserImageKeys(userId)).rejects.toMatchObject({
        statusCode: 503,
        code: 'IMAGE_LIST_FAILED',
      });
    });

    it('should handle unexpected storage listing failures', async () => {
      const secret = 'test-sensitive-storage-key';

      mocks.list.mockRejectedValueOnce(
        new Error(`Listing failed: ${secret}`, {
          cause: { apiKey: secret },
        }),
      );

      const service = createStorageService(env);

      const error = await service.listUserImageKeys(userId).catch((error: unknown) => error);

      expect(error).toBeInstanceOf(Error);
      expect(error).toMatchObject({
        statusCode: 503,
        code: 'IMAGE_LIST_FAILED',
      });
      expect(error).not.toHaveProperty('cause');
      expect(inspect(error, { depth: null })).not.toContain(secret);
    });
  });
});

describe('parseStorageEnv', () => {
  const validEnvironment = {
    SUPABASE_URL: 'https://example.supabase.co',
    SUPABASE_SECRET_KEY: 'sb_secret_test_key',
    SUPABASE_STORAGE_BUCKET: 'dreamverse-images',
  };

  it('should parse valid storage environment variables', () => {
    expect(parseStorageEnv(validEnvironment)).toEqual(validEnvironment);
  });

  it('should use the default storage bucket', () => {
    const result = parseStorageEnv({
      SUPABASE_URL: validEnvironment.SUPABASE_URL,
      SUPABASE_SECRET_KEY: validEnvironment.SUPABASE_SECRET_KEY,
    });

    expect(result.SUPABASE_STORAGE_BUCKET).toBe('dreamverse-images');
  });

  it('should accept a custom storage bucket', () => {
    const result = parseStorageEnv({
      ...validEnvironment,
      SUPABASE_STORAGE_BUCKET: 'dreamverse-test-images',
    });

    expect(result.SUPABASE_STORAGE_BUCKET).toBe('dreamverse-test-images');
  });

  it('should ignore unrelated environment variables', () => {
    const result = parseStorageEnv({
      ...validEnvironment,
      NODE_ENV: 'development',
      PORT: '3333',
      SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test_key',
    });

    expect(result).toEqual(validEnvironment);
  });

  it.each(['SUPABASE_URL', 'SUPABASE_SECRET_KEY'])('should reject missing %s', (field) => {
    expect(() =>
      parseStorageEnv({
        ...validEnvironment,
        [field]: undefined,
      }),
    ).toThrow(`Invalid storage configuration: ${field}`);
  });

  it.each(['', 'invalid-url'])('should reject an invalid storage URL: %s', (url) => {
    expect(() =>
      parseStorageEnv({
        ...validEnvironment,
        SUPABASE_URL: url,
      }),
    ).toThrow('SUPABASE_URL');
  });

  it.each(['', 'invalid-key', 'sb_publishable_test_key', 'sb_secret_', 'sb_secret_invalid key'])(
    'should reject an invalid storage secret key: %s',
    (key) => {
      expect(() =>
        parseStorageEnv({
          ...validEnvironment,
          SUPABASE_SECRET_KEY: key,
        }),
      ).toThrow('SUPABASE_SECRET_KEY');
    },
  );

  it.each([
    '',
    'DreamVerse',
    'dreamverse images',
    'dreamverse/images',
    '-dreamverse',
    'dreamverse_images',
    'a'.repeat(64),
  ])('should reject an invalid storage bucket: %s', (bucket) => {
    expect(() =>
      parseStorageEnv({
        ...validEnvironment,
        SUPABASE_STORAGE_BUCKET: bucket,
      }),
    ).toThrow('SUPABASE_STORAGE_BUCKET');
  });

  it('should report multiple invalid configuration fields', () => {
    expect(() =>
      parseStorageEnv({
        SUPABASE_URL: 'invalid-url',
        SUPABASE_SECRET_KEY: 'invalid-key',
      }),
    ).toThrow('Invalid storage configuration: SUPABASE_URL, SUPABASE_SECRET_KEY');
  });

  it('should not expose credentials in validation errors', () => {
    expect(() =>
      parseStorageEnv({
        ...validEnvironment,
        SUPABASE_SECRET_KEY: 'invalid-private-credential',
      }),
    ).toThrow(/^Invalid storage configuration: SUPABASE_SECRET_KEY$/);
  });
});
