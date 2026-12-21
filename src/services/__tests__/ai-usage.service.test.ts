import { beforeEach, describe, expect, it } from 'vitest';
import type { AiEnv } from '../../config/env.js';
import { parseAiEnv } from '../../config/env.js';
import type { AiMessage } from '../../types/ai.types.js';
import { calculateUsageLimit, createAiUsageService } from '../ai-usage.service.js';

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
      () => timestamp,
    );
  }

  describe('Groq request limits', () => {
    it('should reserve resources for a valid request', () => {
      const service = createService();

      expect(service.reserve('groq', messages)).not.toBeNull();
    });

    it('should enforce the request limit per minute', () => {
      const service = createService();

      for (let index = 0; index < 9; index++) {
        expect(service.reserve('groq', messages)).not.toBeNull();
      }

      expect(service.reserve('groq', messages)).toBeNull();
    });

    it('should restore the request quota after one minute', () => {
      const service = createService();

      for (let index = 0; index < 9; index++) {
        service.reserve('groq', messages);
      }

      expect(service.reserve('groq', messages)).toBeNull();

      timestamp += 60_000;

      expect(service.reserve('groq', messages)).not.toBeNull();
    });

    it('should enforce the daily request limit', () => {
      const service = createService();

      for (let index = 0; index < 90; index++) {
        expect(service.reserve('groq', messages)).not.toBeNull();

        timestamp += 60_000;
      }

      expect(service.reserve('groq', messages)).toBeNull();
    });

    it('should restore the daily quota on the next UTC day', () => {
      const service = createService({
        GROQ_REQUESTS_PER_DAY: 2,
      });

      expect(service.reserve('groq', messages)).not.toBeNull();
      expect(service.reserve('groq', messages)).toBeNull();

      timestamp += 86_400_000;

      expect(service.reserve('groq', messages)).not.toBeNull();
    });

    it('should preserve the rolling minute limit across midnight', () => {
      timestamp = Date.UTC(2026, 11, 16, 23, 59, 30);

      const service = createService();

      for (let index = 0; index < 9; index++) {
        service.reserve('groq', messages);
      }

      timestamp += 30_000;

      expect(service.reserve('groq', messages)).toBeNull();

      timestamp += 30_000;

      expect(service.reserve('groq', messages)).not.toBeNull();
    });
  });

  describe('Groq token limits', () => {
    it('should enforce the token limit per minute', () => {
      const service = createService({
        GROQ_TOKENS_PER_MINUTE: 200,
      });

      expect(service.reserve('groq', messages)).not.toBeNull();
      expect(service.reserve('groq', messages)).toBeNull();
    });

    it('should enforce the daily token limit', () => {
      const service = createService({
        GROQ_TOKENS_PER_DAY: 200,
      });

      expect(service.reserve('groq', messages)).not.toBeNull();

      timestamp += 60_000;

      expect(service.reserve('groq', messages)).toBeNull();
    });

    it('should restore the token quota after one minute', () => {
      const service = createService({
        GROQ_TOKENS_PER_MINUTE: 200,
      });

      expect(service.reserve('groq', messages)).not.toBeNull();
      expect(service.reserve('groq', messages)).toBeNull();

      timestamp += 60_000;

      expect(service.reserve('groq', messages)).not.toBeNull();
    });
  });

  describe('Cloudflare neuron limits', () => {
    it('should enforce the daily neuron limit', () => {
      const service = createService({
        CLOUDFLARE_NEURONS_PER_DAY: 10,
      });

      expect(service.reserve('cloudflare', messages)).not.toBeNull();
      expect(service.reserve('cloudflare', messages)).not.toBeNull();
      expect(service.reserve('cloudflare', messages)).toBeNull();
    });

    it('should restore neuron quota on the next UTC day', () => {
      const service = createService({
        CLOUDFLARE_NEURONS_PER_DAY: 10,
      });

      service.reserve('cloudflare', messages);
      service.reserve('cloudflare', messages);

      expect(service.reserve('cloudflare', messages)).toBeNull();

      timestamp += 86_400_000;

      expect(service.reserve('cloudflare', messages)).not.toBeNull();
    });

    it('should update neurons using actual token usage', () => {
      const service = createService({
        CLOUDFLARE_NEURONS_PER_DAY: 10,
      });

      const reservation = service.reserve('cloudflare', messages);

      expect(reservation).not.toBeNull();

      service.reserve('cloudflare', messages);

      expect(service.reserve('cloudflare', messages)).toBeNull();

      reservation?.settle({
        inputTokens: 1,
        outputTokens: 1,
        totalTokens: 2,
      });

      expect(service.reserve('cloudflare', messages)).not.toBeNull();
    });
  });

  describe('Usage reservations', () => {
    it('should prevent concurrent reservations from exceeding quota', () => {
      const service = createService({
        GROQ_TOKENS_PER_MINUTE: 200,
      });

      const firstReservation = service.reserve('groq', messages);
      const secondReservation = service.reserve('groq', messages);

      expect(firstReservation).not.toBeNull();
      expect(secondReservation).toBeNull();
    });

    it('should replace estimated tokens with actual consumption', () => {
      const service = createService({
        GROQ_TOKENS_PER_MINUTE: 200,
      });

      const reservation = service.reserve('groq', messages);

      expect(reservation).not.toBeNull();
      expect(service.reserve('groq', messages)).toBeNull();

      reservation?.settle({
        inputTokens: 5,
        outputTokens: 5,
        totalTokens: 10,
      });

      expect(service.reserve('groq', messages)).not.toBeNull();
    });

    it('should retain reserved resources when usage is unknown', () => {
      const service = createService({
        GROQ_TOKENS_PER_MINUTE: 200,
      });

      const reservation = service.reserve('groq', messages);

      expect(reservation).not.toBeNull();

      reservation?.settle(null);

      expect(service.reserve('groq', messages)).toBeNull();
    });

    it('should settle a reservation only once', () => {
      const service = createService({
        GROQ_TOKENS_PER_MINUTE: 200,
      });

      const reservation = service.reserve('groq', messages);

      expect(reservation).not.toBeNull();

      reservation?.settle({
        inputTokens: 5,
        outputTokens: 5,
        totalTokens: 10,
      });

      reservation?.settle({
        inputTokens: 1000,
        outputTokens: 1000,
        totalTokens: 2000,
      });

      expect(service.reserve('groq', messages)).not.toBeNull();
    });

    it('should manage provider quotas independently', () => {
      const service = createService({
        GROQ_REQUESTS_PER_MINUTE: 2,
      });

      expect(service.reserve('groq', messages)).not.toBeNull();
      expect(service.reserve('groq', messages)).toBeNull();

      expect(service.reserve('cloudflare', messages)).not.toBeNull();
    });
  });

  describe('Transcription usage limits', () => {
    it('should reserve resources for a valid audio transcription', () => {
      const service = createService();

      expect(service.reserveTranscription(30)).toBe(true);
    });

    it.each([0, -1, NaN, Infinity, 121])('should reject invalid audio duration: %s', (duration) => {
      const service = createService();

      expect(service.reserveTranscription(duration)).toBe(false);
    });

    it('should accept the maximum allowed audio duration', () => {
      const service = createService();

      expect(service.reserveTranscription(120)).toBe(true);
    });

    it('should enforce the request limit per minute', () => {
      const service = createService();

      for (let index = 0; index < 9; index++) {
        expect(service.reserveTranscription(10)).toBe(true);
      }

      expect(service.reserveTranscription(10)).toBe(false);
    });

    it('should restore the request quota after one minute', () => {
      const service = createService({
        GROQ_TRANSCRIPTION_REQUESTS_PER_MINUTE: 2,
      });

      expect(service.reserveTranscription(10)).toBe(true);
      expect(service.reserveTranscription(10)).toBe(false);

      timestamp += 60_000;

      expect(service.reserveTranscription(10)).toBe(true);
    });

    it('should enforce the daily request limit', () => {
      const service = createService();

      for (let index = 0; index < 90; index++) {
        expect(service.reserveTranscription(10)).toBe(true);

        timestamp += 60_000;
      }

      expect(service.reserveTranscription(10)).toBe(false);
    });

    it('should restore the daily request quota on the next UTC day', () => {
      const service = createService({
        GROQ_TRANSCRIPTION_REQUESTS_PER_DAY: 2,
      });

      expect(service.reserveTranscription(10)).toBe(true);
      expect(service.reserveTranscription(10)).toBe(false);

      timestamp += 86_400_000;

      expect(service.reserveTranscription(10)).toBe(true);
    });

    it('should enforce the hourly audio seconds limit', () => {
      const service = createService({
        GROQ_AUDIO_SECONDS_PER_HOUR: 100,
      });

      expect(service.reserveTranscription(60)).toBe(true);
      expect(service.reserveTranscription(30)).toBe(true);
      expect(service.reserveTranscription(10)).toBe(false);
    });

    it('should restore the audio seconds quota after one hour', () => {
      const service = createService({
        GROQ_AUDIO_SECONDS_PER_HOUR: 100,
      });

      expect(service.reserveTranscription(90)).toBe(true);
      expect(service.reserveTranscription(10)).toBe(false);

      timestamp += 3_600_000;

      expect(service.reserveTranscription(90)).toBe(true);
    });

    it('should enforce the daily audio seconds limit', () => {
      const service = createService({
        GROQ_AUDIO_SECONDS_PER_DAY: 100,
      });

      expect(service.reserveTranscription(90)).toBe(true);

      timestamp += 3_600_000;

      expect(service.reserveTranscription(10)).toBe(false);
    });

    it('should restore audio seconds quota on the next UTC day', () => {
      const service = createService({
        GROQ_AUDIO_SECONDS_PER_DAY: 100,
      });

      expect(service.reserveTranscription(90)).toBe(true);
      expect(service.reserveTranscription(10)).toBe(false);

      timestamp += 86_400_000;

      expect(service.reserveTranscription(90)).toBe(true);
    });

    it('should reserve at least ten seconds per transcription', () => {
      const service = createService({
        GROQ_AUDIO_SECONDS_PER_HOUR: 20,
      });

      expect(service.reserveTranscription(1)).toBe(true);
      expect(service.reserveTranscription(1)).toBe(false);
    });

    it('should round fractional audio duration upwards', () => {
      const service = createService({
        GROQ_AUDIO_SECONDS_PER_HOUR: 24,
      });

      expect(service.reserveTranscription(10.1)).toBe(true);
      expect(service.reserveTranscription(10)).toBe(true);
      expect(service.reserveTranscription(10)).toBe(false);
    });

    it('should preserve hourly consumption across midnight', () => {
      timestamp = Date.UTC(2026, 11, 16, 23, 30, 0);

      const service = createService({
        GROQ_AUDIO_SECONDS_PER_HOUR: 100,
      });

      expect(service.reserveTranscription(90)).toBe(true);

      timestamp += 30 * 60_000;

      expect(service.reserveTranscription(10)).toBe(false);

      timestamp += 30 * 60_000;

      expect(service.reserveTranscription(90)).toBe(true);
    });

    it('should manage interpretation and transcription quotas independently', () => {
      const service = createService({
        GROQ_REQUESTS_PER_MINUTE: 2,
        GROQ_TRANSCRIPTION_REQUESTS_PER_MINUTE: 2,
      });

      expect(service.reserve('groq', messages)).not.toBeNull();
      expect(service.reserve('groq', messages)).toBeNull();

      expect(service.reserveTranscription(30)).toBe(true);
      expect(service.reserveTranscription(30)).toBe(false);

      expect(service.reserve('cloudflare', messages)).not.toBeNull();
    });
  });

  describe('Image generation usage limits', () => {
    it('should reserve resources for image generation', () => {
      const service = createService();

      expect(service.reserveImage()).toBe(true);
    });

    it('should enforce the daily image generation quota', () => {
      const service = createService();

      for (let index = 0; index < 90; index++) {
        expect(service.reserveImage()).toBe(true);
      }

      expect(service.reserveImage()).toBe(false);
    });

    it('should respect the configured neuron cost per image', () => {
      const service = createService({
        AI_USAGE_LIMIT_PERCENTAGE: 100,
        CLOUDFLARE_NEURONS_PER_DAY: 400,
        CLOUDFLARE_IMAGE_NEURONS_PER_REQUEST: 200,
      });

      expect(service.reserveImage()).toBe(true);
      expect(service.reserveImage()).toBe(true);
      expect(service.reserveImage()).toBe(false);
    });

    it('should reject text generation when images exhaust the Cloudflare quota', () => {
      const service = createService({
        AI_USAGE_LIMIT_PERCENTAGE: 100,
        CLOUDFLARE_NEURONS_PER_DAY: 100,
      });

      expect(service.reserveImage()).toBe(true);

      expect(service.reserve('cloudflare', messages)).toBeNull();
    });

    it('should reject image generation when text consumes the available Cloudflare quota', () => {
      const service = createService({
        AI_USAGE_LIMIT_PERCENTAGE: 100,
        CLOUDFLARE_NEURONS_PER_DAY: 100,
      });

      expect(service.reserve('cloudflare', messages)).not.toBeNull();

      expect(service.reserveImage()).toBe(false);
    });

    it('should restore image quota on the next UTC day', () => {
      timestamp = Date.UTC(2026, 11, 21, 23, 59, 30);

      const service = createService({
        AI_USAGE_LIMIT_PERCENTAGE: 100,
        CLOUDFLARE_NEURONS_PER_DAY: 100,
      });

      expect(service.reserveImage()).toBe(true);
      expect(service.reserveImage()).toBe(false);

      timestamp += 30_000;

      expect(service.reserveImage()).toBe(true);
    });

    it('should manage Cloudflare image and Groq quotas independently', () => {
      const service = createService({
        AI_USAGE_LIMIT_PERCENTAGE: 100,
        CLOUDFLARE_NEURONS_PER_DAY: 100,
      });

      expect(service.reserveImage()).toBe(true);
      expect(service.reserveImage()).toBe(false);

      expect(service.reserve('groq', messages)).not.toBeNull();
      expect(service.reserveTranscription(30)).toBe(true);
    });

    it('should preserve Groq rolling minute usage across midnight', () => {
      timestamp = Date.UTC(2026, 11, 21, 23, 59, 30);

      const service = createService();

      for (let index = 0; index < 9; index++) {
        expect(service.reserve('groq', messages)).not.toBeNull();
      }

      timestamp += 30_000;

      expect(service.reserveImage()).toBe(true);
      expect(service.reserve('groq', messages)).toBeNull();
    });
  });
});
