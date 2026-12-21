import { vi } from 'vitest';
import { createApp } from '../../app.js';
import { parseSecurityEnv } from '../../config/env.js';
import type { ImageServices } from '../../routes/dream.routes.js';

export function createImageServicesMock() {
  return {
    imageService: {
      generate: vi.fn(),
    },

    draftService: {
      store: vi.fn(),
      get: vi.fn(),
      discard: vi.fn(),
    },

    dreamImageService: {
      saveImage: vi.fn(),
      listImages: vi.fn(),
      getImage: vi.fn(),
      deleteImage: vi.fn(),
    },
  } satisfies ImageServices;
}

export function createTestApp(
  aiService: Parameters<typeof createApp>[0],
  transcriptionService: Parameters<typeof createApp>[1],
  audioUpload: Parameters<typeof createApp>[2],
  imageServices: ImageServices = createImageServicesMock(),
  securityEnv = parseSecurityEnv({
    CORS_ALLOWED_ORIGINS: 'http://localhost:3000,http://localhost:5173',
    AUTH_RATE_LIMIT_MAX: '1000',
    AI_RATE_LIMIT_MAX: '1000',
  }),
) {
  return createApp(aiService, transcriptionService, audioUpload, imageServices, securityEnv);
}
