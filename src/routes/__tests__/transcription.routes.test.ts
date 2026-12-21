import multer from 'multer';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestApp as createApp } from '../../__tests__/helpers/app.js';
import { createWav } from '../../__tests__/helpers/audio.js';
import { parseAiEnv } from '../../config/env.js';
import { AppError } from '../../errors/app-error.js';
import { createAudioUploadMiddleware } from '../../middlewares/audio-upload.middleware.js';
import { getAuthenticatedUser } from '../../services/auth.service.js';
import type { AiEnv } from '../../config/env.js';
import type { AiAudioInput } from '../../types/ai.types.js';
import type { User as SupabaseUser } from '@supabase/supabase-js';

vi.mock('../../services/auth.service.js', () => ({
  getAuthenticatedUser: vi.fn(),
}));

describe('POST /dreams/transcribe', () => {
  const env = parseAiEnv({
    GROQ_API_KEY: 'test-groq-key',
    CLOUDFLARE_ACCOUNT_ID: 'test-account-id',
    CLOUDFLARE_API_TOKEN: 'test-cloudflare-token',
  });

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

  const transcription = {
    text: 'Sonhei que estava caindo e alguém me segurou.',
  };

  const audio = createWav(1);

  const generate = vi.fn();

  const transcribe =
    vi.fn<(audio: AiAudioInput, durationSeconds: number) => Promise<{ text: string }>>();

  const authenticateMock = vi.mocked(getAuthenticatedUser);

  function createTestApp(overrides: Partial<AiEnv> = {}) {
    return createApp(
      { generate },
      { transcribe },
      createAudioUploadMiddleware({
        ...env,
        ...overrides,
      }),
    );
  }

  const app = createTestApp();

  beforeEach(() => {
    vi.resetAllMocks();

    authenticateMock.mockResolvedValue(identity);
    transcribe.mockResolvedValue(transcription);
  });

  describe('Successful transcription', () => {
    it('should return transcribed audio text', async () => {
      const response = await request(app)
        .post('/dreams/transcribe')
        .set('Authorization', `Bearer ${accessToken}`)
        .attach('audio', audio, {
          filename: 'dream.wav',
          contentType: 'audio/wav',
        });

      expect(response.status).toBe(200);
      expect(response.body).toEqual(transcription);

      expect(authenticateMock).toHaveBeenCalledWith(accessToken);

      expect(transcribe).toHaveBeenCalledTimes(1);

      expect(transcribe).toHaveBeenCalledWith(
        {
          buffer: audio,
          mimeType: 'audio/wav',
        },
        expect.any(Number),
      );

      expect(transcribe.mock.calls[0]?.[1]).toBeCloseTo(1);
    });

    it('should not automatically interpret the transcription', async () => {
      const response = await request(app)
        .post('/dreams/transcribe')
        .set('Authorization', `Bearer ${accessToken}`)
        .attach('audio', audio, {
          filename: 'dream.wav',
          contentType: 'audio/wav',
        });

      expect(response.status).toBe(200);
      expect(generate).not.toHaveBeenCalled();
    });

    it('should prevent caching of transcribed audio text', async () => {
      const response = await request(app)
        .post('/dreams/transcribe')
        .set('Authorization', `Bearer ${accessToken}`)
        .attach('audio', audio, {
          filename: 'dream.wav',
          contentType: 'audio/wav',
        });

      expect(response.status).toBe(200);
      expect(response.headers['cache-control']).toBe('no-store');
    });
  });

  describe('Authentication', () => {
    it('should reject unauthenticated requests', async () => {
      const response = await request(app).post('/dreams/transcribe').attach('audio', audio, {
        filename: 'dream.wav',
        contentType: 'audio/wav',
      });

      expect(response.status).toBe(401);
      expect(response.body.error.code).toBe('UNAUTHORIZED');

      expect(authenticateMock).not.toHaveBeenCalled();
      expect(transcribe).not.toHaveBeenCalled();
    });

    it.each([
      {
        statusCode: 401,
        code: 'INVALID_ACCESS_TOKEN',
      },
      {
        statusCode: 403,
        code: 'EMAIL_NOT_VERIFIED',
      },
    ])('should reject authentication error $code', async ({ statusCode, code }) => {
      authenticateMock.mockRejectedValueOnce(
        new AppError('Authentication failed.', statusCode, code),
      );

      const response = await request(app)
        .post('/dreams/transcribe')
        .set('Authorization', `Bearer ${accessToken}`)
        .attach('audio', audio, {
          filename: 'dream.wav',
          contentType: 'audio/wav',
        });

      expect(response.status).toBe(statusCode);
      expect(response.body.error.code).toBe(code);

      expect(transcribe).not.toHaveBeenCalled();
    });
  });

  describe('Audio validation', () => {
    it('should reject non-multipart requests', async () => {
      const response = await request(app)
        .post('/dreams/transcribe')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          audio: 'invalid-audio',
        });

      expect(response.status).toBe(415);
      expect(response.body.error.code).toBe('INVALID_AUDIO_CONTENT_TYPE');

      expect(transcribe).not.toHaveBeenCalled();
    });

    it('should reject unsupported file formats', async () => {
      const response = await request(app)
        .post('/dreams/transcribe')
        .set('Authorization', `Bearer ${accessToken}`)
        .attach('audio', Buffer.from('invalid-file'), {
          filename: 'document.txt',
          contentType: 'text/plain',
        });

      expect(response.status).toBe(415);
      expect(response.body.error.code).toBe('UNSUPPORTED_AUDIO_FORMAT');

      expect(transcribe).not.toHaveBeenCalled();
    });

    it('should reject corrupted audio files', async () => {
      const response = await request(app)
        .post('/dreams/transcribe')
        .set('Authorization', `Bearer ${accessToken}`)
        .attach('audio', Buffer.from('invalid-audio'), {
          filename: 'dream.wav',
          contentType: 'audio/wav',
        });

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('INVALID_AUDIO_FILE');

      expect(transcribe).not.toHaveBeenCalled();
    });

    it('should reject audio exceeding the maximum file size', async () => {
      const response = await request(
        createTestApp({
          AUDIO_MAX_FILE_SIZE_BYTES: 100,
        }),
      )
        .post('/dreams/transcribe')
        .set('Authorization', `Bearer ${accessToken}`)
        .attach('audio', audio, {
          filename: 'dream.wav',
          contentType: 'audio/wav',
        });

      expect(response.status).toBe(413);
      expect(response.body.error.code).toBe('AUDIO_FILE_TOO_LARGE');

      expect(transcribe).not.toHaveBeenCalled();
    });

    it('should reject audio exceeding the maximum duration', async () => {
      const response = await request(
        createTestApp({
          AUDIO_MAX_DURATION_SECONDS: 1,
        }),
      )
        .post('/dreams/transcribe')
        .set('Authorization', `Bearer ${accessToken}`)
        .attach('audio', createWav(2), {
          filename: 'dream.wav',
          contentType: 'audio/wav',
        });

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('AUDIO_DURATION_EXCEEDED');

      expect(transcribe).not.toHaveBeenCalled();
    });
  });

  describe('Transcription service failures', () => {
    it.each([
      {
        statusCode: 429,
        code: 'TRANSCRIPTION_USAGE_LIMIT_EXCEEDED',
      },
      {
        statusCode: 502,
        code: 'INVALID_TRANSCRIPTION_RESPONSE',
      },
      {
        statusCode: 503,
        code: 'TRANSCRIPTION_SERVICE_UNAVAILABLE',
      },
    ])('should return HTTP $statusCode on transcription failure', async ({ statusCode, code }) => {
      transcribe.mockRejectedValueOnce(new AppError('Transcription failed.', statusCode, code));

      const response = await request(app)
        .post('/dreams/transcribe')
        .set('Authorization', `Bearer ${accessToken}`)
        .attach('audio', audio, {
          filename: 'dream.wav',
          contentType: 'audio/wav',
        });

      expect(response.status).toBe(statusCode);
      expect(response.body.error.code).toBe(code);
    });
  });

  describe('Controller validation', () => {
    const controllerApp = createApp(
      { generate },
      { transcribe },
      multer({
        storage: multer.memoryStorage(),
      }).single('audio'),
    );

    it('should reject requests without an audio file', async () => {
      const response = await request(controllerApp)
        .post('/dreams/transcribe')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({});

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('AUDIO_FILE_REQUIRED');

      expect(transcribe).not.toHaveBeenCalled();
    });

    it('should reject audio files without a validated duration', async () => {
      const response = await request(controllerApp)
        .post('/dreams/transcribe')
        .set('Authorization', `Bearer ${accessToken}`)
        .attach('audio', audio, {
          filename: 'dream.wav',
          contentType: 'audio/wav',
        });

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('INVALID_AUDIO_DURATION');

      expect(transcribe).not.toHaveBeenCalled();
    });
  });
});
