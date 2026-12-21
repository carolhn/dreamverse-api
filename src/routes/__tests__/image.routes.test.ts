import express from 'express';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createImageServicesMock, createTestApp } from '../../__tests__/helpers/app.js';
import { createImageController } from '../../controllers/image.controller.js';
import { AppError } from '../../errors/app-error.js';
import { errorHandler } from '../../middlewares/error-handler.js';
import { dreamIdSchema } from '../../schemas/dream-box.schemas.js';
import { withAccountWrite } from '../../services/account-lock.service.js';
import { getAuthenticatedUser } from '../../services/auth.service.js';
import type { ImageGenerationInput } from '../../schemas/image.schemas.js';
import type { AiImageResponse } from '../../types/ai.types.js';
import type { User as SupabaseUser } from '@supabase/supabase-js';

vi.mock('../../services/auth.service.js', () => ({
  getAuthenticatedUser: vi.fn(),
}));

vi.mock('../../services/account-lock.service.js', () => ({
  withAccountWrite: vi.fn(),
}));

describe('Image routes', () => {
  const accessToken = 'test-access-token';

  const userId = '550e8400-e29b-41d4-a716-446655440001';
  const dreamId = '550e8400-e29b-41d4-a716-446655440002';
  const draftId = '550e8400-e29b-41d4-a716-446655440003';
  const imageId = draftId;

  const createdAt = new Date('2026-01-01T12:00:00.000Z');

  const identity: SupabaseUser = {
    id: userId,
    aud: 'authenticated',
    email: 'user@example.com',
    email_confirmed_at: '2026-01-01T00:00:00Z',
    created_at: '2026-01-01T00:00:00Z',
    app_metadata: {},
    user_metadata: {},
  };

  const input: ImageGenerationInput = {
    content: 'I dreamed that I was falling from a mountain.',
    history: [
      {
        role: 'user',
        content: 'My mother caught me before I fell.',
      },
    ],
  };

  const image: AiImageResponse = {
    provider: 'cloudflare',
    model: '@cf/black-forest-labs/flux-1-schnell',
    buffer: Buffer.from([0xff, 0xd8, 0xff, 0xd9]),
    mimeType: 'image/jpeg',
  };

  const draft = {
    id: draftId,
    userId,
    image,
    expiresAt: createdAt.getTime() + 1_800_000,
  };

  const savedImage = {
    id: imageId,
    dreamId,
    messageId: null,
    mimeType: image.mimeType,
    provider: image.provider,
    model: image.model,
    createdAt,
  };

  const imageServices = createImageServicesMock();

  const { imageService, draftService, dreamImageService } = imageServices;

  const authMock = vi.mocked(getAuthenticatedUser);

  const app = createTestApp(
    { generate: vi.fn() },
    { transcribe: vi.fn() },
    (_req, _res, next) => next(),
    imageServices,
  );

  beforeEach(() => {
    vi.resetAllMocks();

    vi.mocked(withAccountWrite).mockImplementation(async (_userId, operation) => operation());

    authMock.mockResolvedValue(identity);

    imageService.generate.mockResolvedValue(image);

    draftService.store.mockReturnValue(draft);
    draftService.get.mockReturnValue(draft);

    dreamImageService.saveImage.mockResolvedValue(savedImage);

    dreamImageService.listImages.mockResolvedValue([savedImage]);

    dreamImageService.getImage.mockResolvedValue({
      buffer: image.buffer,
      mimeType: image.mimeType,
    });

    dreamImageService.deleteImage.mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('POST /dreams/images/generate', () => {
    it('should generate a temporary dream image', async () => {
      const response = await request(app)
        .post('/dreams/images/generate')
        .set('Authorization', `Bearer ${accessToken}`)
        .send(input);

      expect(response.status).toBe(201);

      expect(response.body).toEqual({
        id: draftId,
        mimeType: 'image/jpeg',
        expiresAt: new Date(draft.expiresAt).toISOString(),
      });

      expect(authMock).toHaveBeenCalledWith(accessToken);

      expect(imageService.generate).toHaveBeenCalledWith(input);

      expect(draftService.store).toHaveBeenCalledWith(userId, image);
    });

    it('should generate an image without conversation history', async () => {
      const response = await request(app)
        .post('/dreams/images/generate')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          ...input,
          history: [],
        });

      expect(response.status).toBe(201);

      expect(imageService.generate).toHaveBeenCalledWith({
        ...input,
        history: [],
      });
    });

    it('should ignore client-provided ownership', async () => {
      const response = await request(app)
        .post('/dreams/images/generate')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          ...input,
          userId: 'another-user',
        });

      expect(response.status).toBe(201);

      expect(imageService.generate).toHaveBeenCalledWith(input);

      expect(draftService.store).toHaveBeenCalledWith(userId, image);
    });

    it('should prevent HTTP caching', async () => {
      const response = await request(app)
        .post('/dreams/images/generate')
        .set('Authorization', `Bearer ${accessToken}`)
        .send(input);

      expect(response.status).toBe(201);

      expect(response.headers['cache-control']).toBe('no-store');
    });

    it('should not persist a generated image automatically', async () => {
      const response = await request(app)
        .post('/dreams/images/generate')
        .set('Authorization', `Bearer ${accessToken}`)
        .send(input);

      expect(response.status).toBe(201);

      expect(draftService.store).toHaveBeenCalledOnce();

      expect(dreamImageService.saveImage).not.toHaveBeenCalled();
    });

    it.each([
      {
        name: 'empty body',
        body: {},
      },
      {
        name: 'missing history',
        body: { content: input.content },
      },
      {
        name: 'empty dream content',
        body: { ...input, content: '' },
      },
      {
        name: 'short dream content',
        body: { ...input, content: 'dream' },
      },
      {
        name: 'oversized dream content',
        body: { ...input, content: 'a'.repeat(2001) },
      },
      {
        name: 'invalid conversation role',
        body: {
          ...input,
          history: [{ role: 'system', content: 'Invalid role' }],
        },
      },
      {
        name: 'empty conversation message',
        body: {
          ...input,
          history: [{ role: 'user', content: '' }],
        },
      },
      {
        name: 'oversized conversation message',
        body: {
          ...input,
          history: [{ role: 'user', content: 'a'.repeat(501) }],
        },
      },
      {
        name: 'conversation history exceeding its limit',
        body: {
          ...input,
          history: Array.from({ length: 7 }, () => ({
            role: 'user',
            content: 'Additional dream details.',
          })),
        },
      },
    ])('should reject $name', async ({ body }) => {
      const response = await request(app)
        .post('/dreams/images/generate')
        .set('Authorization', `Bearer ${accessToken}`)
        .send(body);

      expect(response.status).toBe(400);

      expect(response.body.error.code).toBe('VALIDATION_ERROR');

      expect(imageService.generate).not.toHaveBeenCalled();

      expect(draftService.store).not.toHaveBeenCalled();
    });

    it.each([
      {
        statusCode: 429,
        code: 'IMAGE_USAGE_LIMIT_EXCEEDED',
      },
      {
        statusCode: 502,
        code: 'INVALID_IMAGE_RESPONSE',
      },
      {
        statusCode: 503,
        code: 'IMAGE_SERVICE_UNAVAILABLE',
      },
    ])(
      'should return HTTP $statusCode on image generation failure',
      async ({ statusCode, code }) => {
        imageService.generate.mockRejectedValueOnce(
          new AppError('Image generation failed.', statusCode, code),
        );

        const response = await request(app)
          .post('/dreams/images/generate')
          .set('Authorization', `Bearer ${accessToken}`)
          .send(input);

        expect(response.status).toBe(statusCode);
        expect(response.body.error.code).toBe(code);

        expect(draftService.store).not.toHaveBeenCalled();
      },
    );

    it('should return 429 when temporary storage is full', async () => {
      draftService.store.mockImplementationOnce(() => {
        throw new AppError('Temporary image limit exceeded.', 429, 'IMAGE_DRAFT_LIMIT_EXCEEDED');
      });

      const response = await request(app)
        .post('/dreams/images/generate')
        .set('Authorization', `Bearer ${accessToken}`)
        .send(input);

      expect(response.status).toBe(429);

      expect(response.body.error.code).toBe('IMAGE_DRAFT_LIMIT_EXCEEDED');
    });

    it('should verify account availability after image generation', async () => {
      const response = await request(app)
        .post('/dreams/images/generate')
        .set('Authorization', `Bearer ${accessToken}`)
        .send(input);

      expect(response.status).toBe(201);

      expect(withAccountWrite).toHaveBeenCalledExactlyOnceWith(userId, expect.any(Function));

      expect(imageService.generate).toHaveBeenCalledBefore(vi.mocked(withAccountWrite));
      expect(withAccountWrite).toHaveBeenCalledBefore(draftService.store);
    });

    it.each([
      [403, 'ACCOUNT_UNAVAILABLE'],
      [503, 'ACCOUNT_VERIFICATION_UNAVAILABLE'],
    ] as const)(
      'should prevent draft creation when account verification fails with HTTP %s',
      async (statusCode, code) => {
        vi.mocked(withAccountWrite).mockRejectedValueOnce(
          new AppError('Account verification failed.', statusCode, code),
        );

        const response = await request(app)
          .post('/dreams/images/generate')
          .set('Authorization', `Bearer ${accessToken}`)
          .send(input);

        expect(response.status).toBe(statusCode);

        expect(response.body.error.code).toBe(code);

        expect(imageService.generate).toHaveBeenCalledOnce();

        expect(draftService.store).not.toHaveBeenCalled();

        expect(dreamImageService.saveImage).not.toHaveBeenCalled();
      },
    );
  });

  describe('GET /dreams/images/drafts/:id', () => {
    it('should return a temporary image as binary data', async () => {
      const response = await request(app)
        .get(`/dreams/images/drafts/${draftId}`)
        .set('Authorization', `Bearer ${accessToken}`);

      expect(response.status).toBe(200);
      expect(response.body).toEqual(image.buffer);

      expect(response.headers['content-type']).toBe('image/jpeg');

      expect(response.headers['cache-control']).toBe('no-store');

      expect(response.headers['x-content-type-options']).toBe('nosniff');

      expect(draftService.get).toHaveBeenCalledWith(userId, draftId);
    });

    it('should support PNG image previews', async () => {
      const pngImage: AiImageResponse = {
        ...image,
        buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        mimeType: 'image/png',
      };

      draftService.get.mockReturnValueOnce({
        ...draft,
        image: pngImage,
      });

      const response = await request(app)
        .get(`/dreams/images/drafts/${draftId}`)
        .set('Authorization', `Bearer ${accessToken}`);

      expect(response.status).toBe(200);
      expect(response.body).toEqual(pngImage.buffer);

      expect(response.headers['content-type']).toBe('image/png');
    });

    it('should reject invalid draft identifiers', async () => {
      const response = await request(app)
        .get('/dreams/images/drafts/invalid-id')
        .set('Authorization', `Bearer ${accessToken}`);

      expect(response.status).toBe(400);

      expect(response.body.error.code).toBe('VALIDATION_ERROR');

      expect(draftService.get).not.toHaveBeenCalled();
    });

    it('should return 404 for missing or expired drafts', async () => {
      draftService.get.mockImplementationOnce(() => {
        throw new AppError('Temporary image not found or expired.', 404, 'IMAGE_DRAFT_NOT_FOUND');
      });

      const response = await request(app)
        .get(`/dreams/images/drafts/${draftId}`)
        .set('Authorization', `Bearer ${accessToken}`);

      expect(response.status).toBe(404);

      expect(response.body.error.code).toBe('IMAGE_DRAFT_NOT_FOUND');
    });
  });

  describe('DELETE /dreams/images/drafts/:id', () => {
    it('should discard a temporary image', async () => {
      const response = await request(app)
        .delete(`/dreams/images/drafts/${draftId}`)
        .set('Authorization', `Bearer ${accessToken}`);

      expect(response.status).toBe(204);
      expect(response.text).toBe('');

      expect(draftService.discard).toHaveBeenCalledWith(userId, draftId);
    });

    it('should reject invalid draft identifiers', async () => {
      const response = await request(app)
        .delete('/dreams/images/drafts/invalid-id')
        .set('Authorization', `Bearer ${accessToken}`);

      expect(response.status).toBe(400);

      expect(response.body.error.code).toBe('VALIDATION_ERROR');

      expect(draftService.discard).not.toHaveBeenCalled();
    });
  });

  describe('POST /dreams/:id/images', () => {
    it('should save an image associated with a dream', async () => {
      const response = await request(app)
        .post(`/dreams/${dreamId}/images`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ draftId });

      expect(response.status).toBe(201);

      expect(response.body).toEqual({
        ...savedImage,
        createdAt: createdAt.toISOString(),
      });

      expect(dreamImageService.saveImage).toHaveBeenCalledWith(userId, dreamId, draftId);

      expect(imageService.generate).not.toHaveBeenCalled();
    });

    it('should ignore client-provided ownership', async () => {
      const response = await request(app)
        .post(`/dreams/${dreamId}/images`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          draftId,
          userId: 'another-user',
          storageKey: 'external-storage-key',
        });

      expect(response.status).toBe(201);

      expect(dreamImageService.saveImage).toHaveBeenCalledWith(userId, dreamId, draftId);
    });

    it.each([{}, { draftId: '' }, { draftId: 'invalid-id' }, { draftId: null }])(
      'should reject invalid image persistence input',
      async (body) => {
        const response = await request(app)
          .post(`/dreams/${dreamId}/images`)
          .set('Authorization', `Bearer ${accessToken}`)
          .send(body);

        expect(response.status).toBe(400);

        expect(response.body.error.code).toBe('VALIDATION_ERROR');

        expect(dreamImageService.saveImage).not.toHaveBeenCalled();
      },
    );

    it('should reject invalid dream identifiers', async () => {
      const response = await request(app)
        .post('/dreams/invalid-id/images')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ draftId });

      expect(response.status).toBe(400);

      expect(dreamImageService.saveImage).not.toHaveBeenCalled();
    });

    it.each(['DREAM_NOT_FOUND', 'IMAGE_DRAFT_NOT_FOUND'])(
      'should return 404 for %s',
      async (code) => {
        dreamImageService.saveImage.mockRejectedValueOnce(
          new AppError('Resource not found.', 404, code),
        );

        const response = await request(app)
          .post(`/dreams/${dreamId}/images`)
          .set('Authorization', `Bearer ${accessToken}`)
          .send({ draftId });

        expect(response.status).toBe(404);
        expect(response.body.error.code).toBe(code);
      },
    );

    it('should return 503 when image upload fails', async () => {
      dreamImageService.saveImage.mockRejectedValueOnce(
        new AppError('Unable to store the dream image.', 503, 'IMAGE_UPLOAD_FAILED'),
      );

      const response = await request(app)
        .post(`/dreams/${dreamId}/images`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ draftId });

      expect(response.status).toBe(503);

      expect(response.body.error.code).toBe('IMAGE_UPLOAD_FAILED');
    });
  });

  describe('GET /dreams/:id/images', () => {
    it('should list images associated with a dream', async () => {
      const response = await request(app)
        .get(`/dreams/${dreamId}/images`)
        .set('Authorization', `Bearer ${accessToken}`);

      expect(response.status).toBe(200);

      expect(response.body).toEqual({
        images: [
          {
            ...savedImage,
            createdAt: createdAt.toISOString(),
          },
        ],
      });

      expect(dreamImageService.listImages).toHaveBeenCalledWith(userId, dreamId);
    });

    it('should return an empty list for dreams without images', async () => {
      dreamImageService.listImages.mockResolvedValueOnce([]);

      const response = await request(app)
        .get(`/dreams/${dreamId}/images`)
        .set('Authorization', `Bearer ${accessToken}`);

      expect(response.status).toBe(200);

      expect(response.body).toEqual({
        images: [],
      });
    });

    it('should reject invalid dream identifiers', async () => {
      const response = await request(app)
        .get('/dreams/invalid-id/images')
        .set('Authorization', `Bearer ${accessToken}`);

      expect(response.status).toBe(400);

      expect(dreamImageService.listImages).not.toHaveBeenCalled();
    });

    it('should return 404 for inaccessible dreams', async () => {
      dreamImageService.listImages.mockRejectedValueOnce(
        new AppError('Dream not found.', 404, 'DREAM_NOT_FOUND'),
      );

      const response = await request(app)
        .get(`/dreams/${dreamId}/images`)
        .set('Authorization', `Bearer ${accessToken}`);

      expect(response.status).toBe(404);

      expect(response.body.error.code).toBe('DREAM_NOT_FOUND');
    });
  });

  describe('GET /dreams/:id/images/:imageId', () => {
    it('should return a saved image as binary data', async () => {
      const response = await request(app)
        .get(`/dreams/${dreamId}/images/${imageId}`)
        .set('Authorization', `Bearer ${accessToken}`);

      expect(response.status).toBe(200);
      expect(response.body).toEqual(image.buffer);

      expect(response.headers['content-type']).toBe('image/jpeg');

      expect(response.headers['cache-control']).toBe('no-store');

      expect(response.headers['x-content-type-options']).toBe('nosniff');

      expect(dreamImageService.getImage).toHaveBeenCalledWith(userId, dreamId, imageId);
    });

    it.each([`/dreams/invalid-id/images/${imageId}`, `/dreams/${dreamId}/images/invalid-id`])(
      'should reject invalid identifiers',
      async (path) => {
        const response = await request(app).get(path).set('Authorization', `Bearer ${accessToken}`);

        expect(response.status).toBe(400);

        expect(dreamImageService.getImage).not.toHaveBeenCalled();
      },
    );

    it('should return 404 for missing saved images', async () => {
      dreamImageService.getImage.mockRejectedValueOnce(
        new AppError('Dream image not found.', 404, 'DREAM_IMAGE_NOT_FOUND'),
      );

      const response = await request(app)
        .get(`/dreams/${dreamId}/images/${imageId}`)
        .set('Authorization', `Bearer ${accessToken}`);

      expect(response.status).toBe(404);

      expect(response.body.error.code).toBe('DREAM_IMAGE_NOT_FOUND');
    });

    it('should return 503 when image download fails', async () => {
      dreamImageService.getImage.mockRejectedValueOnce(
        new AppError('Unable to retrieve the dream image.', 503, 'IMAGE_DOWNLOAD_FAILED'),
      );

      const response = await request(app)
        .get(`/dreams/${dreamId}/images/${imageId}`)
        .set('Authorization', `Bearer ${accessToken}`);

      expect(response.status).toBe(503);

      expect(response.body.error.code).toBe('IMAGE_DOWNLOAD_FAILED');
    });

    it('should reject unsupported image MIME types', async () => {
      dreamImageService.getImage.mockResolvedValueOnce({
        buffer: Buffer.from('<html>Invalid image</html>'),
        mimeType: 'text/html',
      });

      const response = await request(app)
        .get(`/dreams/${dreamId}/images/${imageId}`)
        .set('Authorization', `Bearer ${accessToken}`);

      expect(response.status).toBe(502);

      expect(response.body.error.code).toBe('INVALID_IMAGE_RESPONSE');
    });
  });

  describe('DELETE /dreams/:id/images/:imageId', () => {
    it('should delete a saved dream image', async () => {
      const response = await request(app)
        .delete(`/dreams/${dreamId}/images/${imageId}`)
        .set('Authorization', `Bearer ${accessToken}`);

      expect(response.status).toBe(204);
      expect(response.text).toBe('');

      expect(dreamImageService.deleteImage).toHaveBeenCalledWith(userId, dreamId, imageId);
    });

    it.each([`/dreams/invalid-id/images/${imageId}`, `/dreams/${dreamId}/images/invalid-id`])(
      'should reject invalid identifiers',
      async (path) => {
        const response = await request(app)
          .delete(path)
          .set('Authorization', `Bearer ${accessToken}`);

        expect(response.status).toBe(400);

        expect(dreamImageService.deleteImage).not.toHaveBeenCalled();
      },
    );

    it('should return 404 for inaccessible images', async () => {
      dreamImageService.deleteImage.mockRejectedValueOnce(
        new AppError('Dream image not found.', 404, 'DREAM_IMAGE_NOT_FOUND'),
      );

      const response = await request(app)
        .delete(`/dreams/${dreamId}/images/${imageId}`)
        .set('Authorization', `Bearer ${accessToken}`);

      expect(response.status).toBe(404);

      expect(response.body.error.code).toBe('DREAM_IMAGE_NOT_FOUND');
    });

    it('should return 503 when storage deletion fails', async () => {
      dreamImageService.deleteImage.mockRejectedValueOnce(
        new AppError('Unable to delete dream images.', 503, 'IMAGE_DELETE_FAILED'),
      );

      const response = await request(app)
        .delete(`/dreams/${dreamId}/images/${imageId}`)
        .set('Authorization', `Bearer ${accessToken}`);

      expect(response.status).toBe(503);

      expect(response.body.error.code).toBe('IMAGE_DELETE_FAILED');
    });
  });

  describe('Authentication', () => {
    it.each([
      {
        method: 'post',
        path: '/dreams/images/generate',
      },
      {
        method: 'get',
        path: `/dreams/images/drafts/${draftId}`,
      },
      {
        method: 'delete',
        path: `/dreams/images/drafts/${draftId}`,
      },
      {
        method: 'post',
        path: `/dreams/${dreamId}/images`,
      },
      {
        method: 'get',
        path: `/dreams/${dreamId}/images`,
      },
      {
        method: 'get',
        path: `/dreams/${dreamId}/images/${imageId}`,
      },
      {
        method: 'delete',
        path: `/dreams/${dreamId}/images/${imageId}`,
      },
    ] as const)(
      'should reject unauthenticated $method $path requests',
      async ({ method, path }) => {
        const response = await request(app)[method](path);

        expect(response.status).toBe(401);

        expect(response.body.error.code).toBe('UNAUTHORIZED');

        expect(authMock).not.toHaveBeenCalled();

        expect(imageService.generate).not.toHaveBeenCalled();
        expect(draftService.store).not.toHaveBeenCalled();
        expect(draftService.get).not.toHaveBeenCalled();
        expect(draftService.discard).not.toHaveBeenCalled();

        expect(dreamImageService.saveImage).not.toHaveBeenCalled();

        expect(dreamImageService.listImages).not.toHaveBeenCalled();

        expect(dreamImageService.getImage).not.toHaveBeenCalled();

        expect(dreamImageService.deleteImage).not.toHaveBeenCalled();
      },
    );

    it('should reject invalid access tokens', async () => {
      authMock.mockRejectedValueOnce(
        new AppError('Invalid access token.', 401, 'INVALID_ACCESS_TOKEN'),
      );

      const response = await request(app)
        .post('/dreams/images/generate')
        .set('Authorization', 'Bearer invalid-token')
        .send(input);

      expect(response.status).toBe(401);

      expect(response.body.error.code).toBe('INVALID_ACCESS_TOKEN');

      expect(imageService.generate).not.toHaveBeenCalled();
    });
  });

  describe('Controller protection', () => {
    it('should require an authenticated identity in the controller', async () => {
      const testApp = express();

      const controller = createImageController(imageService, draftService, dreamImageService);

      testApp.use(express.json());

      testApp.post('/generate', controller.generate);

      testApp.use(errorHandler);

      const response = await request(testApp).post('/generate').send(input);

      expect(response.status).toBe(401);

      expect(response.body.error.code).toBe('UNAUTHORIZED');

      expect(imageService.generate).not.toHaveBeenCalled();
    });

    it('should handle unexpected identifier validation errors', async () => {
      vi.spyOn(dreamIdSchema, 'validateSync').mockImplementationOnce(() => {
        throw new Error('Unexpected validation error');
      });

      vi.spyOn(console, 'error').mockImplementation(() => {});

      const response = await request(app)
        .get(`/dreams/images/drafts/${draftId}`)
        .set('Authorization', `Bearer ${accessToken}`);

      expect(response.status).toBe(500);

      expect(response.body.error.code).toBe('INTERNAL_SERVER_ERROR');

      expect(draftService.get).not.toHaveBeenCalled();
    });
  });
});
