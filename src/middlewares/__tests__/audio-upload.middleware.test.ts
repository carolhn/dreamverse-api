import express from 'express';
import { parseBuffer } from 'music-metadata';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createWav } from '../../__tests__/helpers/audio.js';
import type { AiEnv } from '../../config/env.js';
import { parseAiEnv } from '../../config/env.js';
import { createAudioUploadMiddleware } from '../audio-upload.middleware.js';
import { errorHandler } from '../error-handler.js';

vi.mock('music-metadata', async (importOriginal) => {
  const actual = await importOriginal<typeof import('music-metadata')>();

  return {
    ...actual,
    parseBuffer: vi.fn(actual.parseBuffer),
  };
});

describe('Audio Upload Middleware', () => {
  const env = parseAiEnv({
    GROQ_API_KEY: 'test-groq-key',
    CLOUDFLARE_ACCOUNT_ID: 'test-account-id',
    CLOUDFLARE_API_TOKEN: 'test-cloudflare-token',
  });

  function createApp(overrides: Partial<AiEnv> = {}) {
    const app = express();

    const audioUpload = createAudioUploadMiddleware({
      ...env,
      ...overrides,
    });

    app.post('/upload', audioUpload, (req, res) => {
      res.status(200).json({
        duration: req.audioDurationSeconds,
        size: req.file?.size,
      });
    });

    app.use(errorHandler);

    return app;
  }

  describe('Valid audio files', () => {
    it('should accept a valid WAV audio file', async () => {
      const audio = createWav(1);

      const response = await request(createApp()).post('/upload').attach('audio', audio, {
        filename: 'dream.wav',
        contentType: 'audio/wav',
      });

      expect(response.status).toBe(200);
      expect(response.body.duration).toBeCloseTo(1);
      expect(response.body.size).toBe(audio.length);
    });

    it('should accept audio at the maximum allowed duration', async () => {
      const response = await request(
        createApp({
          AUDIO_MAX_DURATION_SECONDS: 120,
        }),
      )
        .post('/upload')
        .attach('audio', createWav(120), {
          filename: 'dream.wav',
          contentType: 'audio/wav',
        });

      expect(response.status).toBe(200);
      expect(response.body.duration).toBeCloseTo(120);
    });

    it('should accept audio at the maximum allowed file size', async () => {
      const audio = createWav(1);

      const response = await request(
        createApp({
          AUDIO_MAX_FILE_SIZE_BYTES: audio.length,
        }),
      )
        .post('/upload')
        .attach('audio', audio, {
          filename: 'dream.wav',
          contentType: 'audio/wav',
        });

      expect(response.status).toBe(200);
      expect(response.body.size).toBe(audio.length);
    });
  });

  describe('Request validation', () => {
    it('should reject non-multipart requests', async () => {
      const response = await request(createApp()).post('/upload').send({ audio: 'invalid-audio' });

      expect(response.status).toBe(415);
      expect(response.body.error.code).toBe('INVALID_AUDIO_CONTENT_TYPE');
    });

    it('should reject requests without an audio file', async () => {
      const response = await request(createApp())
        .post('/upload')
        .set('Content-Type', 'multipart/form-data; boundary=test-boundary')
        .send('--test-boundary--\r\n');

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('AUDIO_FILE_REQUIRED');
    });

    it('should reject empty audio files', async () => {
      const response = await request(createApp()).post('/upload').attach('audio', Buffer.alloc(0), {
        filename: 'empty.wav',
        contentType: 'audio/wav',
      });

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('AUDIO_FILE_REQUIRED');
    });

    it('should reject unexpected file fields', async () => {
      const response = await request(createApp()).post('/upload').attach('file', createWav(1), {
        filename: 'dream.wav',
        contentType: 'audio/wav',
      });

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('INVALID_AUDIO_UPLOAD');
    });

    it('should reject multiple audio files', async () => {
      const audio = createWav(1);

      const response = await request(createApp())
        .post('/upload')
        .attach('audio', audio, {
          filename: 'first.wav',
          contentType: 'audio/wav',
        })
        .attach('audio', audio, {
          filename: 'second.wav',
          contentType: 'audio/wav',
        });

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('INVALID_AUDIO_UPLOAD');
    });

    it('should reject unexpected form fields', async () => {
      const response = await request(createApp())
        .post('/upload')
        .field('unexpected', 'value')
        .attach('audio', createWav(1), {
          filename: 'dream.wav',
          contentType: 'audio/wav',
        });

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('INVALID_AUDIO_UPLOAD');
    });
  });

  describe('Audio file validation', () => {
    it('should reject unsupported MIME types', async () => {
      const response = await request(createApp())
        .post('/upload')
        .attach('audio', Buffer.from('test'), {
          filename: 'document.txt',
          contentType: 'text/plain',
        });

      expect(response.status).toBe(415);
      expect(response.body.error.code).toBe('UNSUPPORTED_AUDIO_FORMAT');
    });

    it('should reject corrupted audio files', async () => {
      const response = await request(createApp())
        .post('/upload')
        .attach('audio', Buffer.from('invalid-audio-content'), {
          filename: 'dream.wav',
          contentType: 'audio/wav',
        });

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('INVALID_AUDIO_FILE');
    });

    it('should reject audio exceeding the maximum file size', async () => {
      const response = await request(
        createApp({
          AUDIO_MAX_FILE_SIZE_BYTES: 100,
        }),
      )
        .post('/upload')
        .attach('audio', createWav(1), {
          filename: 'dream.wav',
          contentType: 'audio/wav',
        });

      expect(response.status).toBe(413);
      expect(response.body.error.code).toBe('AUDIO_FILE_TOO_LARGE');
    });

    it('should reject audio exceeding the maximum duration', async () => {
      const response = await request(
        createApp({
          AUDIO_MAX_DURATION_SECONDS: 1,
        }),
      )
        .post('/upload')
        .attach('audio', createWav(2), {
          filename: 'dream.wav',
          contentType: 'audio/wav',
        });

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('AUDIO_DURATION_EXCEEDED');
    });
  });

  describe('Audio metadata validation', () => {
    it('should detect audio using audio track information', async () => {
      const audio = createWav(1);
      const metadata = await parseBuffer(audio);
      const format = { ...metadata.format };

      delete format.numberOfChannels;

      format.trackInfo = [
        {
          audio: {
            channels: 1,
          },
        },
      ];

      vi.mocked(parseBuffer).mockResolvedValueOnce({
        ...metadata,
        format,
      });

      const response = await request(createApp()).post('/upload').attach('audio', audio, {
        filename: 'dream.wav',
        contentType: 'audio/wav',
      });

      expect(response.status).toBe(200);
      expect(response.body.duration).toBeCloseTo(1);
    });

    it('should reject files without audio tracks', async () => {
      const audio = createWav(1);
      const metadata = await parseBuffer(audio);
      const format = { ...metadata.format };

      format.numberOfChannels = 0;
      format.trackInfo = [];

      vi.mocked(parseBuffer).mockResolvedValueOnce({
        ...metadata,
        format,
      });

      const response = await request(createApp()).post('/upload').attach('audio', audio, {
        filename: 'dream.wav',
        contentType: 'audio/wav',
      });

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('INVALID_AUDIO_FILE');
    });

    it('should reject files containing video tracks', async () => {
      const audio = createWav(1);
      const metadata = await parseBuffer(audio);
      const format = { ...metadata.format };

      format.trackInfo = [
        {
          video: {
            pixelWidth: 640,
            pixelHeight: 480,
          },
        },
      ];

      vi.mocked(parseBuffer).mockResolvedValueOnce({
        ...metadata,
        format,
      });

      const response = await request(createApp()).post('/upload').attach('audio', audio, {
        filename: 'dream.wav',
        contentType: 'audio/wav',
      });

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('INVALID_AUDIO_FILE');
    });

    it.each([
      { name: 'missing duration', duration: undefined },
      { name: 'zero duration', duration: 0 },
      { name: 'negative duration', duration: -1 },
      { name: 'NaN duration', duration: NaN },
      { name: 'infinite duration', duration: Infinity },
    ])('should reject $name', async ({ duration }) => {
      const audio = createWav(1);
      const metadata = await parseBuffer(audio);
      const format = { ...metadata.format };

      if (duration === undefined) {
        delete format.duration;
      } else {
        format.duration = duration;
      }

      vi.mocked(parseBuffer).mockResolvedValueOnce({
        ...metadata,
        format,
      });

      const response = await request(createApp()).post('/upload').attach('audio', audio, {
        filename: 'dream.wav',
        contentType: 'audio/wav',
      });

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('INVALID_AUDIO_DURATION');
    });
  });
});
