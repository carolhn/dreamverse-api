import type { StorageEnv } from '../config/env.js';
import { createSupabaseAdmin } from '../config/supabase.js';

import { AppError } from '../errors/app-error.js';

import type { AiImageResponse } from '../types/ai.types.js';

type ImageFile = Pick<AiImageResponse, 'buffer' | 'mimeType'>;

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

  return {
    upload,
    download,
    remove,
  };
}
