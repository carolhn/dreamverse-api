import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryAiUsageStore } from '../../__tests__/helpers/ai-usage-store.js';
import { parseAiEnv } from '../../config/env.js';
import { AiProviderError } from '../../errors/ai-provider-error.js';
import { AppError } from '../../errors/app-error.js';
import { createAiUsageService } from '../ai-usage.service.js';
import { transcribeWithGroq } from '../groq.service.js';
import { createTranscriptionService } from '../transcription.service.js';
import type { AiAudioInput } from '../../types/ai.types.js';

vi.mock('../groq.service.js', () => ({
  transcribeWithGroq: vi.fn(),
}));

describe('Transcription Service', () => {
  const env = parseAiEnv({
    GROQ_API_KEY: 'test-groq-key',
    CLOUDFLARE_ACCOUNT_ID: 'test-account-id',
    CLOUDFLARE_API_TOKEN: 'test-cloudflare-token',
  });

  const audio: AiAudioInput = {
    buffer: Buffer.from('fictional-audio-content'),
    mimeType: 'audio/ogg',
  };

  const transcription = 'Sonhei que estava caindo e alguém me segurou.';

  const reserveTranscription = vi.fn<(durationSeconds: number) => Promise<boolean>>();

  const groqMock = vi.mocked(transcribeWithGroq);

  const service = createTranscriptionService(env, {
    reserveTranscription,
  });

  beforeEach(() => {
    vi.resetAllMocks();

    reserveTranscription.mockResolvedValue(true);
    groqMock.mockResolvedValue(transcription);
  });

  describe('Successful transcription', () => {
    it('should return transcribed audio text', async () => {
      const result = await service.transcribe(audio, 30);

      expect(result).toEqual({
        text: transcription,
      });

      expect(reserveTranscription).toHaveBeenCalledWith(30);
      expect(groqMock).toHaveBeenCalledWith(audio, env);
      expect(groqMock).toHaveBeenCalledTimes(1);
    });

    it('should reserve usage before calling the provider', async () => {
      groqMock.mockImplementationOnce(async () => {
        expect(reserveTranscription).toHaveBeenCalledWith(30);

        return transcription;
      });

      await service.transcribe(audio, 30);

      expect(reserveTranscription).toHaveBeenCalledTimes(1);
    });

    it('should accept the maximum allowed audio duration', async () => {
      await expect(service.transcribe(audio, 120)).resolves.toEqual({
        text: transcription,
      });

      expect(reserveTranscription).toHaveBeenCalledWith(120);
    });
  });

  describe('Audio duration validation', () => {
    it.each([0, -1, NaN, Infinity, -Infinity])(
      'should reject invalid audio duration: %s',
      async (duration) => {
        await expect(service.transcribe(audio, duration)).rejects.toMatchObject({
          statusCode: 400,
          code: 'INVALID_AUDIO_DURATION',
        });

        expect(reserveTranscription).not.toHaveBeenCalled();
        expect(groqMock).not.toHaveBeenCalled();
      },
    );

    it('should reject audio exceeding the maximum duration', async () => {
      await expect(service.transcribe(audio, 121)).rejects.toMatchObject({
        statusCode: 400,
        code: 'AUDIO_DURATION_EXCEEDED',
      });

      expect(reserveTranscription).not.toHaveBeenCalled();
      expect(groqMock).not.toHaveBeenCalled();
    });
  });

  describe('Usage limits', () => {
    it('should reject transcription when the local quota is exhausted', async () => {
      reserveTranscription.mockResolvedValueOnce(false);

      await expect(service.transcribe(audio, 30)).rejects.toMatchObject({
        statusCode: 429,
        code: 'TRANSCRIPTION_USAGE_LIMIT_EXCEEDED',
      });

      expect(groqMock).not.toHaveBeenCalled();
    });

    it('should handle provider rate limit errors', async () => {
      groqMock.mockRejectedValueOnce(new AiProviderError('groq', 'http', 429));

      await expect(service.transcribe(audio, 30)).rejects.toMatchObject({
        statusCode: 429,
        code: 'TRANSCRIPTION_USAGE_LIMIT_EXCEEDED',
      });

      expect(groqMock).toHaveBeenCalledTimes(1);
    });

    it('should retain reserved usage when the provider fails', async () => {
      const limitedEnv = {
        ...env,
        GROQ_TRANSCRIPTION_REQUESTS_PER_MINUTE: 2,
      };

      const usageService = createAiUsageService(
        limitedEnv,
        createMemoryAiUsageStore(() => Date.UTC(2026, 11, 17)),
      );

      const limitedService = createTranscriptionService(limitedEnv, usageService);

      groqMock.mockRejectedValueOnce(new AiProviderError('groq', 'network'));

      await expect(limitedService.transcribe(audio, 30)).rejects.toMatchObject({
        statusCode: 503,
        code: 'TRANSCRIPTION_SERVICE_UNAVAILABLE',
      });

      await expect(limitedService.transcribe(audio, 30)).rejects.toMatchObject({
        statusCode: 429,
        code: 'TRANSCRIPTION_USAGE_LIMIT_EXCEEDED',
      });

      expect(groqMock).toHaveBeenCalledTimes(1);
    });
  });

  describe('Provider failures', () => {
    it('should reject invalid transcription responses', async () => {
      groqMock.mockRejectedValueOnce(new AiProviderError('groq', 'invalid_response'));

      await expect(service.transcribe(audio, 30)).rejects.toMatchObject({
        statusCode: 502,
        code: 'INVALID_TRANSCRIPTION_RESPONSE',
      });
    });

    it.each(['timeout', 'network'] as const)('should handle provider %s errors', async (type) => {
      groqMock.mockRejectedValueOnce(new AiProviderError('groq', type));

      await expect(service.transcribe(audio, 30)).rejects.toMatchObject({
        statusCode: 503,
        code: 'TRANSCRIPTION_SERVICE_UNAVAILABLE',
      });
    });

    it.each([400, 401, 403, 408, 500, 502, 503])(
      'should handle provider HTTP status %s',
      async (status) => {
        groqMock.mockRejectedValueOnce(new AiProviderError('groq', 'http', status));

        await expect(service.transcribe(audio, 30)).rejects.toMatchObject({
          statusCode: 503,
          code: 'TRANSCRIPTION_SERVICE_UNAVAILABLE',
        });

        expect(groqMock).toHaveBeenCalledTimes(1);
      },
    );

    it('should propagate unexpected errors', async () => {
      const error = new Error('Unexpected error');

      groqMock.mockRejectedValueOnce(error);

      await expect(service.transcribe(audio, 30)).rejects.toBe(error);
    });
  });

  describe('Usage persistence failures', () => {
    it('should not call Groq when transcription usage reservation fails', async () => {
      reserveTranscription.mockRejectedValueOnce(
        new AppError('AI usage control is temporarily unavailable.', 503, 'AI_USAGE_UNAVAILABLE'),
      );

      await expect(service.transcribe(audio, 30)).rejects.toMatchObject({
        statusCode: 503,
        code: 'AI_USAGE_UNAVAILABLE',
      });

      expect(reserveTranscription).toHaveBeenCalledWith(30);
      expect(groqMock).not.toHaveBeenCalled();
    });
  });
});
