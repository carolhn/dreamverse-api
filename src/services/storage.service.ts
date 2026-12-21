import { createSupabaseAdmin } from '../config/supabase.js';
import { AppError } from '../errors/app-error.js';
import type { StorageEnv } from '../config/env.js';
import type { AiImageResponse } from '../types/ai.types.js';

type ImageFile = Pick<AiImageResponse, 'buffer' | 'mimeType'>;

const LIST_PAGE_SIZE = 100;

const USER_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function createStorageService(env: StorageEnv) {
  const supabase = createSupabaseAdmin(env);

  const bucket = supabase.storage.from(env.SUPABASE_STORAGE_BUCKET);

  async function upload(storageKey: string, image: ImageFile): Promise<void> {
    try {
      const { error } = await bucket.upload(storageKey, image.buffer, {
        contentType: image.mimeType,
        cacheControl: '0',
        upsert: false,
      });

      if (error) {
        throw error;
      }
    } catch {
      throw new AppError('Unable to store the dream image.', 503, 'IMAGE_UPLOAD_FAILED');
    }
  }

  async function download(storageKey: string): Promise<Buffer> {
    try {
      const { data, error } = await bucket.download(storageKey);

      if (error || !data) {
        throw new Error('Image download failed.');
      }

      return Buffer.from(await data.arrayBuffer());
    } catch {
      throw new AppError('Unable to retrieve the dream image.', 503, 'IMAGE_DOWNLOAD_FAILED');
    }
  }

  async function remove(storageKeys: string[]): Promise<void> {
    if (storageKeys.length === 0) {
      return;
    }

    try {
      const { error } = await bucket.remove(storageKeys);

      if (error) {
        throw error;
      }
    } catch {
      throw new AppError('Unable to delete dream images.', 503, 'IMAGE_DELETE_FAILED');
    }
  }

  async function listFiles(folder: string): Promise<string[]> {
    const storageKeys: string[] = [];

    let offset = 0;

    for (;;) {
      const { data, error } = await bucket.list(folder, {
        limit: LIST_PAGE_SIZE,
        offset,
        sortBy: {
          column: 'name',
          order: 'asc',
        },
      });

      if (error || !data) {
        throw new Error('Storage listing failed.');
      }

      for (const item of data) {
        if (!item.name || item.name === '.' || item.name === '..' || /[/\\]/.test(item.name)) {
          throw new Error('Invalid storage entry.');
        }

        const storageKey = `${folder}/${item.name}`;

        if (item.id === null) {
          const nestedKeys = await listFiles(storageKey);

          storageKeys.push(...nestedKeys);
        } else {
          storageKeys.push(storageKey);
        }
      }

      if (data.length < LIST_PAGE_SIZE) {
        return storageKeys;
      }

      offset += data.length;
    }
  }

  async function listUserImageKeys(userId: string): Promise<string[]> {
    if (!USER_ID_PATTERN.test(userId)) {
      throw new AppError('Invalid user identifier.', 400, 'INVALID_USER_ID');
    }

    try {
      return await listFiles(userId);
    } catch {
      throw new AppError('Unable to list user dream images.', 503, 'IMAGE_LIST_FAILED');
    }
  }

  return {
    upload,
    download,
    remove,
    listUserImageKeys,
  };
}
