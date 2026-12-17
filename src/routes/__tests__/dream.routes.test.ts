import type { User as SupabaseUser } from '@supabase/supabase-js';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../app.js';
import { AppError } from '../../errors/app-error.js';
import { getAuthenticatedUser } from '../../services/auth.service.js';
import type { AiMessage, AiResponse } from '../../types/ai.types.js';

vi.mock('../../services/auth.service.js', () => ({
  getAuthenticatedUser: vi.fn(),
}));

describe('POST /dreams/interpret', () => {
  const accessToken = 'test-access-token';

  const identity: SupabaseUser = {
    id: 'a5a0b1e2-1e3b-4e1b-8ad1-123456789012',
    aud: 'authenticated',
    email: 'user@example.com',
    email_confirmed_at: '2026-01-01T00:00:00Z',
    created_at: '2026-01-01T00:00:00Z',
    app_metadata: {},
    user_metadata: {},
  };

  const input = {
    content: 'Sonhei que estava caindo e alguém me segurou.',
  };

  const interpretation = {
    title: 'O amparo na queda',
    interpretation: {
      summary: 'A queda pode representar momentos de insegurança.',
      emotions: ['Insegurança', 'Alívio'],
      followUpQuestion: 'Como você se sentiu ao ser segurado?',
    },
  };

  const aiResponse: AiResponse = {
    provider: 'groq',
    model: 'openai/gpt-oss-20b',
    content: JSON.stringify(interpretation),
    usage: {
      inputTokens: 300,
      outputTokens: 200,
      totalTokens: 500,
    },
  };

  const generate = vi.fn<(messages: AiMessage[]) => Promise<AiResponse>>();

  const authenticateMock = vi.mocked(getAuthenticatedUser);

  const app = createApp({ generate }, { transcribe: vi.fn() }, (_req, _res, next) => next());

  beforeEach(() => {
    vi.resetAllMocks();

    authenticateMock.mockResolvedValue(identity);
    generate.mockResolvedValue(aiResponse);
  });

  describe('Successful requests', () => {
    it('should return a structured dream interpretation', async () => {
      const response = await request(app)
        .post('/dreams/interpret')
        .set('Authorization', `Bearer ${accessToken}`)
        .send(input);

      expect(response.status).toBe(200);
      expect(response.body).toEqual(interpretation);

      expect(authenticateMock).toHaveBeenCalledWith(accessToken);
      expect(generate).toHaveBeenCalledTimes(1);
    });

    it('should prevent HTTP caching of dream interpretations', async () => {
      const response = await request(app)
        .post('/dreams/interpret')
        .set('Authorization', `Bearer ${accessToken}`)
        .send(input);

      expect(response.status).toBe(200);
      expect(response.headers['cache-control']).toBe('no-store');
    });

    it('should trim whitespace from dream content', async () => {
      const response = await request(app)
        .post('/dreams/interpret')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          content: `   ${input.content}   `,
        });

      expect(response.status).toBe(200);

      expect(generate).toHaveBeenCalledWith([
        {
          role: 'system',
          content: expect.any(String),
        },
        {
          role: 'user',
          content: JSON.stringify({
            dream: input.content,
          }),
        },
      ]);
    });

    it('should ignore unexpected request fields', async () => {
      const response = await request(app)
        .post('/dreams/interpret')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          ...input,
          userId: 'another-user',
          provider: 'unknown-provider',
        });

      expect(response.status).toBe(200);

      expect(generate).toHaveBeenCalledWith([
        {
          role: 'system',
          content: expect.any(String),
        },
        {
          role: 'user',
          content: JSON.stringify({
            dream: input.content,
          }),
        },
      ]);
    });
  });

  describe('Authentication', () => {
    it('should reject unauthenticated requests', async () => {
      const response = await request(app).post('/dreams/interpret').send(input);

      expect(response.status).toBe(401);
      expect(response.body.error.code).toBe('UNAUTHORIZED');

      expect(authenticateMock).not.toHaveBeenCalled();
      expect(generate).not.toHaveBeenCalled();
    });

    it('should reject invalid access tokens', async () => {
      authenticateMock.mockRejectedValueOnce(
        new AppError('Invalid access token.', 401, 'INVALID_ACCESS_TOKEN'),
      );

      const response = await request(app)
        .post('/dreams/interpret')
        .set('Authorization', 'Bearer invalid-token')
        .send(input);

      expect(response.status).toBe(401);
      expect(response.body.error.code).toBe('INVALID_ACCESS_TOKEN');

      expect(generate).not.toHaveBeenCalled();
    });

    it('should reject users without a verified email', async () => {
      authenticateMock.mockRejectedValueOnce(
        new AppError('A verified email is required.', 403, 'EMAIL_NOT_VERIFIED'),
      );

      const response = await request(app)
        .post('/dreams/interpret')
        .set('Authorization', `Bearer ${accessToken}`)
        .send(input);

      expect(response.status).toBe(403);
      expect(response.body.error.code).toBe('EMAIL_NOT_VERIFIED');

      expect(generate).not.toHaveBeenCalled();
    });
  });

  describe('Request validation', () => {
    it.each([
      { name: 'missing content', body: {} },
      { name: 'empty content', body: { content: '' } },
      { name: 'whitespace content', body: { content: '   ' } },
      { name: 'content below minimum length', body: { content: 'dream' } },
      { name: 'null content', body: { content: null } },
      { name: 'numeric content', body: { content: 1234567890 } },
      { name: 'boolean content', body: { content: true } },
      {
        name: 'object content',
        body: { content: { text: 'A fictional dream' } },
      },
      {
        name: 'content exceeding maximum length',
        body: { content: 'a'.repeat(2001) },
      },
    ])('should reject $name', async ({ body }) => {
      const response = await request(app)
        .post('/dreams/interpret')
        .set('Authorization', `Bearer ${accessToken}`)
        .send(body);

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');

      expect(generate).not.toHaveBeenCalled();
    });
  });

  describe('AI service failures', () => {
    it('should return 502 when the AI response is invalid', async () => {
      generate.mockResolvedValueOnce({
        ...aiResponse,
        content: 'Invalid JSON response',
      });

      const response = await request(app)
        .post('/dreams/interpret')
        .set('Authorization', `Bearer ${accessToken}`)
        .send(input);

      expect(response.status).toBe(502);
      expect(response.body.error.code).toBe('INVALID_DREAM_INTERPRETATION');
    });

    it.each([
      {
        statusCode: 429,
        code: 'AI_USAGE_LIMIT_EXCEEDED',
      },
      {
        statusCode: 503,
        code: 'AI_SERVICE_UNAVAILABLE',
      },
    ])('should return HTTP $statusCode on AI failure', async ({ statusCode, code }) => {
      generate.mockRejectedValueOnce(new AppError('AI request failed.', statusCode, code));

      const response = await request(app)
        .post('/dreams/interpret')
        .set('Authorization', `Bearer ${accessToken}`)
        .send(input);

      expect(response.status).toBe(statusCode);
      expect(response.body.error.code).toBe(code);
    });
  });
});
