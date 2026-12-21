import { beforeEach, describe, expect, it } from 'vitest';
import { createMemoryAiUsageStore } from '../../__tests__/helpers/ai-usage-store.js';
import { parseAiEnv } from '../../config/env.js';
import { calculateUsageLimit, createAiUsageService } from '../ai-usage.service.js';
import type { AiEnv } from '../../config/env.js';
import type { AiMessage } from '../../types/ai.types.js';

describe('calculateUsageLimit', () => {
  it.each([
    [100, 90, 90],
    [10, 90, 9],
    [8000, 90, 7200],
    [200000, 90, 180000],
    [10000, 90, 9000],
    [100, 80, 80],
    [100, 100, 100],
    [3, 90, 2],
  ])('should calculate %i with %i percent as %i', (limit, percentage, expected) => {
    expect(calculateUsageLimit(limit, percentage)).toBe(expected);
  });
});

describe('AI Usage Service', () => {
  const env = parseAiEnv({
    GROQ_API_KEY: 'test-groq-key',
    CLOUDFLARE_ACCOUNT_ID: 'test-account-id',
    CLOUDFLARE_API_TOKEN: 'test-cloudflare-token',
    AI_MAX_OUTPUT_TOKENS: '100',
  });

  const messages: AiMessage[] = [
    {
      role: 'user',
      content: 'dream',
    },
  ];

  let timestamp: number;

  beforeEach(() => {
    timestamp = Date.UTC(2026, 11, 16, 0, 0, 0);
  });

  function createService(overrides: Partial<AiEnv> = {}) {
    return createAiUsageService(
      {
        ...env,
        ...overrides,
      },
      createMemoryAiUsageStore(() => timestamp),
    );
  }

  describe('Groq request limits', () => {
    it('should reserve resources for a valid request', async () => {
      const service = createService();

      expect(await service.reserve('groq', messages)).not.toBeNull();
    });

    it('should enforce the request limit per minute', async () => {
      const service = createService();

      for (let index = 0; index < 9; index++) {
        expect(await service.reserve('groq', messages)).not.toBeNull();
      }

      expect(await service.reserve('groq', messages)).toBeNull();
    });

    it('should restore the request quota after one minute', async () => {
      const service = createService();

      for (let index = 0; index < 9; index++) {
        await service.reserve('groq', messages);
      }

      expect(await service.reserve('groq', messages)).toBeNull();

      timestamp += 60_000;

      expect(await service.reserve('groq', messages)).not.toBeNull();
    });

    it('should enforce the daily request limit', async () => {
      const service = createService();

      for (let index = 0; index < 90; index++) {
        expect(await service.reserve('groq', messages)).not.toBeNull();

        timestamp += 60_000;
      }

      expect(await service.reserve('groq', messages)).toBeNull();
    });

    it('should restore the daily quota on the next UTC day', async () => {
      const service = createService({
        GROQ_REQUESTS_PER_DAY: 2,
      });

      expect(await service.reserve('groq', messages)).not.toBeNull();
      expect(await service.reserve('groq', messages)).toBeNull();

      timestamp += 86_400_000;

      expect(await service.reserve('groq', messages)).not.toBeNull();
    });

    it('should preserve the rolling minute limit across midnight', async () => {
      timestamp = Date.UTC(2026, 11, 16, 23, 59, 30);

      const service = createService();

      for (let index = 0; index < 9; index++) {
        await service.reserve('groq', messages);
      }

      timestamp += 30_000;

      expect(await service.reserve('groq', messages)).toBeNull();

      timestamp += 30_000;

      expect(await service.reserve('groq', messages)).not.toBeNull();
    });
  });

  describe('Groq token limits', () => {
    it('should enforce the token limit per minute', async () => {
      const service = createService({
        GROQ_TOKENS_PER_MINUTE: 200,
      });

      expect(await service.reserve('groq', messages)).not.toBeNull();
      expect(await service.reserve('groq', messages)).toBeNull();
    });

    it('should enforce the daily token limit', async () => {
      const service = createService({
        GROQ_TOKENS_PER_DAY: 200,
      });

      expect(await service.reserve('groq', messages)).not.toBeNull();

      timestamp += 60_000;

      expect(await service.reserve('groq', messages)).toBeNull();
    });

    it('should restore the token quota after one minute', async () => {
      const service = createService({
        GROQ_TOKENS_PER_MINUTE: 200,
      });

      expect(await service.reserve('groq', messages)).not.toBeNull();
      expect(await service.reserve('groq', messages)).toBeNull();

      timestamp += 60_000;

      expect(await service.reserve('groq', messages)).not.toBeNull();
    });
  });

  describe('Cloudflare neuron limits', () => {
    it('should enforce the daily neuron limit', async () => {
      const service = createService({
        CLOUDFLARE_NEURONS_PER_DAY: 10,
      });

      expect(await service.reserve('cloudflare', messages)).not.toBeNull();
      expect(await service.reserve('cloudflare', messages)).not.toBeNull();
      expect(await service.reserve('cloudflare', messages)).toBeNull();
    });

    it('should restore neuron quota on the next UTC day', async () => {
      const service = createService({
        CLOUDFLARE_NEURONS_PER_DAY: 10,
      });

      await service.reserve('cloudflare', messages);
      await service.reserve('cloudflare', messages);

      expect(await service.reserve('cloudflare', messages)).toBeNull();

      timestamp += 86_400_000;

      expect(await service.reserve('cloudflare', messages)).not.toBeNull();
    });

    it('should update neurons using actual token usage', async () => {
      const service = createService({
        CLOUDFLARE_NEURONS_PER_DAY: 10,
      });

      const reservation = await service.reserve('cloudflare', messages);

      expect(reservation).not.toBeNull();

      await service.reserve('cloudflare', messages);

      expect(await service.reserve('cloudflare', messages)).toBeNull();

      await reservation?.settle({
        inputTokens: 1,
        outputTokens: 1,
        totalTokens: 2,
      });

      expect(await service.reserve('cloudflare', messages)).not.toBeNull();
    });
  });

  describe('Usage reservations', () => {
    it('should prevent concurrent reservations from exceeding quota', async () => {
      const service = createService({
        GROQ_TOKENS_PER_MINUTE: 200,
      });

      const [firstReservation, secondReservation] = await Promise.all([
        service.reserve('groq', messages),
        service.reserve('groq', messages),
      ]);

      expect(firstReservation).not.toBeNull();
      expect(secondReservation).toBeNull();
    });

    it('should replace estimated tokens with actual consumption', async () => {
      const service = createService({
        GROQ_TOKENS_PER_MINUTE: 200,
      });

      const reservation = await service.reserve('groq', messages);

      expect(reservation).not.toBeNull();
      expect(await service.reserve('groq', messages)).toBeNull();

      await reservation?.settle({
        inputTokens: 5,
        outputTokens: 5,
        totalTokens: 10,
      });

      expect(await service.reserve('groq', messages)).not.toBeNull();
    });

    it('should retain reserved resources when usage is unknown', async () => {
      const service = createService({
        GROQ_TOKENS_PER_MINUTE: 200,
      });

      const reservation = await service.reserve('groq', messages);

      expect(reservation).not.toBeNull();

      await reservation?.settle(null);

      expect(await service.reserve('groq', messages)).toBeNull();
    });

    it('should settle a reservation only once', async () => {
      const service = createService({
        GROQ_TOKENS_PER_MINUTE: 200,
      });

      const reservation = await service.reserve('groq', messages);

      expect(reservation).not.toBeNull();

      await reservation?.settle({
        inputTokens: 5,
        outputTokens: 5,
        totalTokens: 10,
      });

      await reservation?.settle({
        inputTokens: 1000,
        outputTokens: 1000,
        totalTokens: 2000,
      });

      expect(await service.reserve('groq', messages)).not.toBeNull();
    });

    it('should manage provider quotas independently', async () => {
      const service = createService({
        GROQ_REQUESTS_PER_MINUTE: 2,
      });

      expect(await service.reserve('groq', messages)).not.toBeNull();
      expect(await service.reserve('groq', messages)).toBeNull();

      expect(await service.reserve('cloudflare', messages)).not.toBeNull();
    });
  });

  describe('Transcription usage limits', () => {
    it('should reserve resources for a valid audio transcription', async () => {
      const service = createService();

      expect(await service.reserveTranscription(30)).toBe(true);
    });

    it.each([0, -1, NaN, Infinity, 121])(
      'should reject invalid audio duration: %s',
      async (duration) => {
        const service = createService();

        expect(await service.reserveTranscription(duration)).toBe(false);
      },
    );

    it('should accept the maximum allowed audio duration', async () => {
      const service = createService();

      expect(await service.reserveTranscription(120)).toBe(true);
    });

    it('should enforce the request limit per minute', async () => {
      const service = createService();

      for (let index = 0; index < 9; index++) {
        expect(await service.reserveTranscription(10)).toBe(true);
      }

      expect(await service.reserveTranscription(10)).toBe(false);
    });

    it('should restore the request quota after one minute', async () => {
      const service = createService({
        GROQ_TRANSCRIPTION_REQUESTS_PER_MINUTE: 2,
      });

      expect(await service.reserveTranscription(10)).toBe(true);
      expect(await service.reserveTranscription(10)).toBe(false);

      timestamp += 60_000;

      expect(await service.reserveTranscription(10)).toBe(true);
    });

    it('should enforce the daily request limit', async () => {
      const service = createService();

      for (let index = 0; index < 90; index++) {
        expect(await service.reserveTranscription(10)).toBe(true);

        timestamp += 60_000;
      }

      expect(await service.reserveTranscription(10)).toBe(false);
    });

    it('should restore the daily request quota on the next UTC day', async () => {
      const service = createService({
        GROQ_TRANSCRIPTION_REQUESTS_PER_DAY: 2,
      });

      expect(await service.reserveTranscription(10)).toBe(true);
      expect(await service.reserveTranscription(10)).toBe(false);

      timestamp += 86_400_000;

      expect(await service.reserveTranscription(10)).toBe(true);
    });

    it('should enforce the hourly audio seconds limit', async () => {
      const service = createService({
        GROQ_AUDIO_SECONDS_PER_HOUR: 100,
      });

      expect(await service.reserveTranscription(60)).toBe(true);
      expect(await service.reserveTranscription(30)).toBe(true);
      expect(await service.reserveTranscription(10)).toBe(false);
    });

    it('should restore the audio seconds quota after one hour', async () => {
      const service = createService({
        GROQ_AUDIO_SECONDS_PER_HOUR: 100,
      });

      expect(await service.reserveTranscription(90)).toBe(true);
      expect(await service.reserveTranscription(10)).toBe(false);

      timestamp += 3_600_000;

      expect(await service.reserveTranscription(90)).toBe(true);
    });

    it('should enforce the daily audio seconds limit', async () => {
      const service = createService({
        GROQ_AUDIO_SECONDS_PER_DAY: 100,
      });

      expect(await service.reserveTranscription(90)).toBe(true);

      timestamp += 3_600_000;

      expect(await service.reserveTranscription(10)).toBe(false);
    });

    it('should restore audio seconds quota on the next UTC day', async () => {
      const service = createService({
        GROQ_AUDIO_SECONDS_PER_DAY: 100,
      });

      expect(await service.reserveTranscription(90)).toBe(true);
      expect(await service.reserveTranscription(10)).toBe(false);

      timestamp += 86_400_000;

      expect(await service.reserveTranscription(90)).toBe(true);
    });

    it('should reserve at least ten seconds per transcription', async () => {
      const service = createService({
        GROQ_AUDIO_SECONDS_PER_HOUR: 20,
      });

      expect(await service.reserveTranscription(1)).toBe(true);
      expect(await service.reserveTranscription(1)).toBe(false);
    });

    it('should round fractional audio duration upwards', async () => {
      const service = createService({
        GROQ_AUDIO_SECONDS_PER_HOUR: 24,
      });

      expect(await service.reserveTranscription(10.1)).toBe(true);
      expect(await service.reserveTranscription(10)).toBe(true);
      expect(await service.reserveTranscription(10)).toBe(false);
    });

    it('should preserve hourly consumption across midnight', async () => {
      timestamp = Date.UTC(2026, 11, 16, 23, 30, 0);

      const service = createService({
        GROQ_AUDIO_SECONDS_PER_HOUR: 100,
      });

      expect(await service.reserveTranscription(90)).toBe(true);

      timestamp += 30 * 60_000;

      expect(await service.reserveTranscription(10)).toBe(false);

      timestamp += 30 * 60_000;

      expect(await service.reserveTranscription(90)).toBe(true);
    });

    it('should manage interpretation and transcription quotas independently', async () => {
      const service = createService({
        GROQ_REQUESTS_PER_MINUTE: 2,
        GROQ_TRANSCRIPTION_REQUESTS_PER_MINUTE: 2,
      });

      expect(await service.reserve('groq', messages)).not.toBeNull();
      expect(await service.reserve('groq', messages)).toBeNull();

      expect(await service.reserveTranscription(30)).toBe(true);
      expect(await service.reserveTranscription(30)).toBe(false);

      expect(await service.reserve('cloudflare', messages)).not.toBeNull();
    });
  });

  describe('Image generation usage limits', () => {
    it('should reserve resources for image generation', async () => {
      const service = createService();

      expect(await service.reserveImage()).toBe(true);
    });

    it('should enforce the daily image generation quota', async () => {
      const service = createService();

      for (let index = 0; index < 90; index++) {
        expect(await service.reserveImage()).toBe(true);
      }

      expect(await service.reserveImage()).toBe(false);
    });

    it('should respect the configured neuron cost per image', async () => {
      const service = createService({
        AI_USAGE_LIMIT_PERCENTAGE: 100,
        CLOUDFLARE_NEURONS_PER_DAY: 400,
        CLOUDFLARE_IMAGE_NEURONS_PER_REQUEST: 200,
      });

      expect(await service.reserveImage()).toBe(true);
      expect(await service.reserveImage()).toBe(true);
      expect(await service.reserveImage()).toBe(false);
    });

    it('should reject text generation when images exhaust the Cloudflare quota', async () => {
      const service = createService({
        AI_USAGE_LIMIT_PERCENTAGE: 100,
        CLOUDFLARE_NEURONS_PER_DAY: 100,
      });

      expect(await service.reserveImage()).toBe(true);

      expect(await service.reserve('cloudflare', messages)).toBeNull();
    });

    it('should reject image generation when text consumes the available Cloudflare quota', async () => {
      const service = createService({
        AI_USAGE_LIMIT_PERCENTAGE: 100,
        CLOUDFLARE_NEURONS_PER_DAY: 100,
      });

      expect(await service.reserve('cloudflare', messages)).not.toBeNull();

      expect(await service.reserveImage()).toBe(false);
    });

    it('should restore image quota on the next UTC day', async () => {
      timestamp = Date.UTC(2026, 11, 21, 23, 59, 30);

      const service = createService({
        AI_USAGE_LIMIT_PERCENTAGE: 100,
        CLOUDFLARE_NEURONS_PER_DAY: 100,
      });

      expect(await service.reserveImage()).toBe(true);
      expect(await service.reserveImage()).toBe(false);

      timestamp += 30_000;

      expect(await service.reserveImage()).toBe(true);
    });

    it('should manage Cloudflare image and Groq quotas independently', async () => {
      const service = createService({
        AI_USAGE_LIMIT_PERCENTAGE: 100,
        CLOUDFLARE_NEURONS_PER_DAY: 100,
      });

      expect(await service.reserveImage()).toBe(true);
      expect(await service.reserveImage()).toBe(false);

      expect(await service.reserve('groq', messages)).not.toBeNull();
      expect(await service.reserveTranscription(30)).toBe(true);
    });

    it('should preserve Groq rolling minute usage across midnight', async () => {
      timestamp = Date.UTC(2026, 11, 21, 23, 59, 30);

      const service = createService();

      for (let index = 0; index < 9; index++) {
        expect(await service.reserve('groq', messages)).not.toBeNull();
      }

      timestamp += 30_000;

      expect(await service.reserveImage()).toBe(true);
      expect(await service.reserve('groq', messages)).toBeNull();
    });
  });
});
