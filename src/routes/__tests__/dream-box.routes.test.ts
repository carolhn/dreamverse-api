import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestApp as createApp } from '../../__tests__/helpers/app.js';
import * as dreamBoxController from '../../controllers/dream-box.controller.js';
import { AppError } from '../../errors/app-error.js';
import { errorHandler } from '../../middlewares/error-handler.js';
import { listDreamsSchema } from '../../schemas/dream-box.schemas.js';
import * as authService from '../../services/auth.service.js';
import * as dreamBoxService from '../../services/dream-box.service.js';
import type { SaveDreamInput } from '../../schemas/dream-box.schemas.js';
import type { User as SupabaseUser } from '@supabase/supabase-js';

vi.mock('../../services/auth.service.js', () => ({
  getAuthenticatedUser: vi.fn(),
  syncUserProfile: vi.fn(),
}));

vi.mock('../../services/dream-box.service.js', () => ({
  saveDream: vi.fn(),
  listDreams: vi.fn(),
  getDream: vi.fn(),
  deleteDream: vi.fn(),
}));

describe('Dream Box routes', () => {
  const accessToken = 'test-access-token';
  const userId = '550e8400-e29b-41d4-a716-446655440001';
  const dreamId = '550e8400-e29b-41d4-a716-446655440002';
  const savedAt = new Date('2026-12-18T12:00:00.000Z');
  const identity: SupabaseUser = {
    id: userId,
    aud: 'authenticated',
    email: 'user@example.com',
    email_confirmed_at: '2026-01-01T00:00:00Z',
    created_at: '2026-01-01T00:00:00Z',
    app_metadata: {},
    user_metadata: {
      first_name: 'Test',
      last_name: 'User',
    },
  };

  const profile = {
    id: userId,
    email: 'user@example.com',
    firstName: 'Test',
    lastName: 'User',
    avatarUrl: null,
  };

  const input: SaveDreamInput = {
    content: 'I dreamed that I was falling from a high place.',
    source: 'text',
    dreamedAt: '2026-12-18',
    result: {
      title: 'Falling and support',
      interpretation: {
        summary: 'Falling may symbolize vulnerability.',
        emotions: ['Fear', 'Relief'],
        followUpQuestion: 'How did you feel during the dream?',
      },
    },
    history: [
      {
        role: 'user',
        content: 'I felt scared.',
      },
      {
        role: 'assistant',
        content: 'This may reflect vulnerability.',
      },
    ],
  };

  const dreamSummary = {
    id: dreamId,
    title: input.result.title,
    source: input.source,
    dreamedAt: input.dreamedAt ?? null,
    savedAt,
  };

  const savedDream: Awaited<ReturnType<typeof dreamBoxService.saveDream>> = {
    ...dreamSummary,
    content: input.content,
    interpretation: input.result.interpretation,
    history: [
      {
        id: 'message-1',
        role: 'user',
        content: 'I felt scared.',
      },
      {
        id: 'message-2',
        role: 'assistant',
        content: 'This may reflect vulnerability.',
      },
    ],
  };

  const generate = vi.fn();
  const transcribe = vi.fn();

  const app = createApp({ generate }, { transcribe }, (_req, _res, next) => next());

  beforeEach(() => {
    vi.resetAllMocks();

    vi.mocked(authService.getAuthenticatedUser).mockResolvedValue(identity);
    vi.mocked(authService.syncUserProfile).mockResolvedValue(profile);
    vi.mocked(dreamBoxService.saveDream).mockResolvedValue(savedDream);
    vi.mocked(dreamBoxService.getDream).mockResolvedValue(savedDream);
    vi.mocked(dreamBoxService.listDreams).mockResolvedValue({
      dreams: [dreamSummary],
      pagination: {
        total: 1,
        limit: 20,
        offset: 0,
      },
    });
    vi.mocked(dreamBoxService.deleteDream).mockResolvedValue(undefined);
  });

  describe('POST /dreams', () => {
    it('should save a dream with its interpretation and history', async () => {
      const response = await request(app)
        .post('/dreams')
        .set('Authorization', `Bearer ${accessToken}`)
        .send(input);

      expect(response.status).toBe(201);
      expect(response.body).toEqual({
        ...savedDream,
        savedAt: savedAt.toISOString(),
      });

      expect(authService.syncUserProfile).toHaveBeenCalledWith(identity);
      expect(dreamBoxService.saveDream).toHaveBeenCalledWith(userId, input);
    });

    it('should save a dream without conversation history or dream date', async () => {
      const response = await request(app)
        .post('/dreams')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          content: input.content,
          source: 'audio',
          result: input.result,
        });

      expect(response.status).toBe(201);
      expect(dreamBoxService.saveDream).toHaveBeenCalledWith(userId, {
        content: input.content,
        source: 'audio',
        result: input.result,
        history: [],
      });
    });

    it('should accept a null dream date', async () => {
      const response = await request(app)
        .post('/dreams')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          ...input,
          dreamedAt: null,
        });

      expect(response.status).toBe(201);
      expect(dreamBoxService.saveDream).toHaveBeenCalledWith(
        userId,
        expect.objectContaining({
          dreamedAt: null,
        }),
      );
    });

    it('should ignore client-provided ownership and saved timestamps', async () => {
      const response = await request(app)
        .post('/dreams')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          ...input,
          userId: 'another-user',
          savedAt: '2020-01-01T00:00:00Z',
          id: 'another-dream',
        });

      expect(response.status).toBe(201);
      expect(dreamBoxService.saveDream).toHaveBeenCalledWith(userId, input);
    });

    it('should trim dream content and conversation messages', async () => {
      const response = await request(app)
        .post('/dreams')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          ...input,
          content: `  ${input.content}  `,
          history: [
            {
              role: 'user',
              content: '  I felt scared.  ',
            },
          ],
        });

      expect(response.status).toBe(201);
      expect(dreamBoxService.saveDream).toHaveBeenCalledWith(userId, {
        ...input,
        history: [
          {
            role: 'user',
            content: 'I felt scared.',
          },
        ],
      });
    });

    it('should not consume AI resources when saving a dream', async () => {
      const response = await request(app)
        .post('/dreams')
        .set('Authorization', `Bearer ${accessToken}`)
        .send(input);

      expect(response.status).toBe(201);
      expect(generate).not.toHaveBeenCalled();
      expect(transcribe).not.toHaveBeenCalled();
    });

    it('should prevent HTTP caching', async () => {
      const response = await request(app)
        .post('/dreams')
        .set('Authorization', `Bearer ${accessToken}`)
        .send(input);

      expect(response.headers['cache-control']).toBe('no-store');
    });

    it('should reject saving when profile synchronization fails', async () => {
      vi.mocked(authService.syncUserProfile).mockRejectedValue(
        new AppError('Invalid user profile.', 422, 'INVALID_USER_PROFILE'),
      );

      const response = await request(app)
        .post('/dreams')
        .set('Authorization', `Bearer ${accessToken}`)
        .send(input);

      expect(response.status).toBe(422);
      expect(response.body.error.code).toBe('INVALID_USER_PROFILE');
      expect(dreamBoxService.saveDream).not.toHaveBeenCalled();
    });

    describe('Request validation', () => {
      it.each([
        {
          name: 'empty body',
          body: {},
        },
        {
          name: 'invalid dream content',
          body: {
            ...input,
            content: 'dream',
          },
        },
        {
          name: 'missing source',
          body: {
            ...input,
            source: undefined,
          },
        },
        {
          name: 'invalid source',
          body: {
            ...input,
            source: 'video',
          },
        },
        {
          name: 'missing interpretation',
          body: {
            ...input,
            result: undefined,
          },
        },
        {
          name: 'empty interpretation title',
          body: {
            ...input,
            result: {
              ...input.result,
              title: '',
            },
          },
        },
        {
          name: 'invalid date format',
          body: {
            ...input,
            dreamedAt: '18/12/2026',
          },
        },
        {
          name: 'invalid month',
          body: {
            ...input,
            dreamedAt: '2026-13-01',
          },
        },
        {
          name: 'invalid calendar date',
          body: {
            ...input,
            dreamedAt: '2026-02-30',
          },
        },
        {
          name: 'invalid year',
          body: {
            ...input,
            dreamedAt: '0000-12-18',
          },
        },
        {
          name: 'invalid message role',
          body: {
            ...input,
            history: [
              {
                role: 'system',
                content: 'Invalid message.',
              },
            ],
          },
        },
        {
          name: 'empty message content',
          body: {
            ...input,
            history: [
              {
                role: 'user',
                content: '   ',
              },
            ],
          },
        },
        {
          name: 'non-string message content',
          body: {
            ...input,
            history: [
              {
                role: 'user',
                content: 123,
              },
            ],
          },
        },
        {
          name: 'message exceeding maximum length',
          body: {
            ...input,
            history: [
              {
                role: 'user',
                content: 'a'.repeat(501),
              },
            ],
          },
        },
        {
          name: 'too many conversation messages',
          body: {
            ...input,
            history: Array.from({ length: 31 }, () => ({
              role: 'user',
              content: 'Example message.',
            })),
          },
        },
        {
          name: 'null conversation history',
          body: {
            ...input,
            history: null,
          },
        },
      ])('should reject $name', async ({ body }) => {
        const response = await request(app)
          .post('/dreams')
          .set('Authorization', `Bearer ${accessToken}`)
          .send(body);

        expect(response.status).toBe(400);
        expect(response.body.error.code).toBe('VALIDATION_ERROR');
        expect(authService.syncUserProfile).not.toHaveBeenCalled();
        expect(dreamBoxService.saveDream).not.toHaveBeenCalled();
      });
    });
  });

  describe('GET /dreams', () => {
    it('should list saved dreams using default pagination', async () => {
      const response = await request(app)
        .get('/dreams')
        .set('Authorization', `Bearer ${accessToken}`);

      expect(response.status).toBe(200);

      expect(response.body).toEqual({
        dreams: [
          {
            ...dreamSummary,
            savedAt: savedAt.toISOString(),
          },
        ],
        pagination: {
          total: 1,
          limit: 20,
          offset: 0,
        },
      });

      expect(dreamBoxService.listDreams).toHaveBeenCalledWith(userId, {
        limit: 20,
        offset: 0,
      });

      expect(response.headers['cache-control']).toBe('no-store');
    });

    it('should accept custom pagination parameters', async () => {
      const response = await request(app)
        .get('/dreams?limit=10&offset=20')
        .set('Authorization', `Bearer ${accessToken}`);

      expect(response.status).toBe(200);
      expect(dreamBoxService.listDreams).toHaveBeenCalledWith(userId, {
        limit: 10,
        offset: 20,
      });
    });

    it('should ignore ownership provided in query parameters', async () => {
      const response = await request(app)
        .get('/dreams?userId=another-user')
        .set('Authorization', `Bearer ${accessToken}`);

      expect(response.status).toBe(200);
      expect(dreamBoxService.listDreams).toHaveBeenCalledWith(userId, {
        limit: 20,
        offset: 0,
      });
    });

    it('should return an empty list when no dreams are saved', async () => {
      vi.mocked(dreamBoxService.listDreams).mockResolvedValue({
        dreams: [],
        pagination: {
          total: 0,
          limit: 20,
          offset: 0,
        },
      });

      const response = await request(app)
        .get('/dreams')
        .set('Authorization', `Bearer ${accessToken}`);

      expect(response.status).toBe(200);
      expect(response.body.dreams).toEqual([]);
      expect(response.body.pagination.total).toBe(0);
    });

    it.each([
      'limit=0',
      'limit=51',
      'limit=invalid',
      'limit=1.5',
      'offset=-1',
      'offset=invalid',
      'offset=2.5',
    ])('should reject invalid pagination: %s', async (query) => {
      const response = await request(app)
        .get(`/dreams?${query}`)
        .set('Authorization', `Bearer ${accessToken}`);

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
      expect(dreamBoxService.listDreams).not.toHaveBeenCalled();
    });

    it('should propagate unexpected validation errors', async () => {
      const validationSpy = vi
        .spyOn(listDreamsSchema, 'validateSync')
        .mockImplementationOnce(() => {
          throw new Error('Unexpected validation error.');
        });

      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      try {
        const response = await request(app)
          .get('/dreams')
          .set('Authorization', `Bearer ${accessToken}`);

        expect(response.status).toBe(500);
        expect(response.body.error.code).toBe('INTERNAL_SERVER_ERROR');
        expect(dreamBoxService.listDreams).not.toHaveBeenCalled();
      } finally {
        validationSpy.mockRestore();
        consoleSpy.mockRestore();
      }
    });
  });

  describe('GET /dreams/:id', () => {
    it('should retrieve a saved dream with its conversation', async () => {
      const response = await request(app)
        .get(`/dreams/${dreamId}`)
        .set('Authorization', `Bearer ${accessToken}`);

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        ...savedDream,
        savedAt: savedAt.toISOString(),
      });
      expect(dreamBoxService.getDream).toHaveBeenCalledWith(userId, dreamId);
      expect(response.headers['cache-control']).toBe('no-store');
    });

    it('should reject an invalid dream UUID', async () => {
      const response = await request(app)
        .get('/dreams/invalid-id')
        .set('Authorization', `Bearer ${accessToken}`);

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
      expect(dreamBoxService.getDream).not.toHaveBeenCalled();
    });

    it('should return 404 when the dream is not accessible', async () => {
      vi.mocked(dreamBoxService.getDream).mockRejectedValue(
        new AppError('Dream not found.', 404, 'DREAM_NOT_FOUND'),
      );

      const response = await request(app)
        .get(`/dreams/${dreamId}`)
        .set('Authorization', `Bearer ${accessToken}`);

      expect(response.status).toBe(404);
      expect(response.body.error.code).toBe('DREAM_NOT_FOUND');
    });
  });

  describe('DELETE /dreams/:id', () => {
    it('should delete a saved dream', async () => {
      const response = await request(app)
        .delete(`/dreams/${dreamId}`)
        .set('Authorization', `Bearer ${accessToken}`);

      expect(response.status).toBe(204);
      expect(response.text).toBe('');
      expect(dreamBoxService.deleteDream).toHaveBeenCalledWith(userId, dreamId);
    });

    it('should reject an invalid dream UUID', async () => {
      const response = await request(app)
        .delete('/dreams/invalid-id')
        .set('Authorization', `Bearer ${accessToken}`);

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
      expect(dreamBoxService.deleteDream).not.toHaveBeenCalled();
    });

    it('should return 404 when the dream cannot be deleted', async () => {
      vi.mocked(dreamBoxService.deleteDream).mockRejectedValue(
        new AppError('Dream not found.', 404, 'DREAM_NOT_FOUND'),
      );

      const response = await request(app)
        .delete(`/dreams/${dreamId}`)
        .set('Authorization', `Bearer ${accessToken}`);

      expect(response.status).toBe(404);
      expect(response.body.error.code).toBe('DREAM_NOT_FOUND');
    });
  });

  describe('Authentication', () => {
    const endpoints = [
      { method: 'post', path: '/dreams' },
      { method: 'get', path: '/dreams' },
      { method: 'get', path: `/dreams/${dreamId}` },
      { method: 'delete', path: `/dreams/${dreamId}` },
    ] as const;

    it.each(endpoints)(
      'should require authentication for $method $path',
      async ({ method, path }) => {
        const response = await request(app)[method](path);

        expect(response.status).toBe(401);
        expect(response.body.error.code).toBe('UNAUTHORIZED');
        expect(dreamBoxService.saveDream).not.toHaveBeenCalled();
        expect(dreamBoxService.listDreams).not.toHaveBeenCalled();
        expect(dreamBoxService.getDream).not.toHaveBeenCalled();
        expect(dreamBoxService.deleteDream).not.toHaveBeenCalled();
      },
    );

    it.each(endpoints)(
      'should reject invalid authentication for $method $path',
      async ({ method, path }) => {
        vi.mocked(authService.getAuthenticatedUser).mockRejectedValue(
          new AppError('Invalid session.', 401, 'INVALID_SESSION'),
        );

        const response = await request(app)
          [method](path)
          .set('Authorization', 'Bearer invalid-token');

        expect(response.status).toBe(401);
        expect(response.body.error.code).toBe('INVALID_SESSION');
        expect(dreamBoxService.saveDream).not.toHaveBeenCalled();
        expect(dreamBoxService.listDreams).not.toHaveBeenCalled();
        expect(dreamBoxService.getDream).not.toHaveBeenCalled();
        expect(dreamBoxService.deleteDream).not.toHaveBeenCalled();
      },
    );
  });

  describe('Controller authentication protection', () => {
    it('should reject requests without an authenticated identity', async () => {
      const controllerApp = express();

      controllerApp.use(express.json());

      controllerApp.post('/dreams', dreamBoxController.saveDream);

      controllerApp.use(errorHandler);

      const response = await request(controllerApp).post('/dreams').send(input);

      expect(response.status).toBe(401);
      expect(response.body.error.code).toBe('UNAUTHORIZED');
      expect(dreamBoxService.saveDream).not.toHaveBeenCalled();
    });
  });
});
