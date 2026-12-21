import type { AiEnv } from '../config/env.js';
import type { AiUsageScope } from '../models/ai-usage.model.js';
import type { AiMessage, AiProvider, AiUsage } from '../types/ai.types.js';
import type { createAiUsageStore, UsageSnapshotEntry } from './ai-usage-store.service.js';

const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
const ONE_MILLION = 1_000_000;
const MIN_AUDIO_SECONDS = 10;

type AiUsageStore = ReturnType<typeof createAiUsageStore>;

interface UsageReservation {
  settle: (usage: AiUsage | null) => Promise<void>;
}

export function calculateUsageLimit(limit: number, percentage: number): number {
  return Math.floor((limit * percentage) / 100);
}

function estimateInputTokens(messages: AiMessage[]): number {
  return messages.reduce(
    (total, message) => total + Buffer.byteLength(message.content, 'utf8') + 32,
    32,
  );
}

function sumUnits(entries: readonly UsageSnapshotEntry[]): number {
  return entries.reduce((total, entry) => total + entry.units, 0);
}

function getDailyEntries(entries: readonly UsageSnapshotEntry[], timestamp: number) {
  const dayStart = Math.floor(timestamp / DAY_MS) * DAY_MS;

  return entries.filter((entry) => entry.timestamp >= dayStart);
}

export function createAiUsageService(env: AiEnv, store: AiUsageStore) {
  const percentage = env.AI_USAGE_LIMIT_PERCENTAGE;

  const limits = {
    groqRequestsPerMinute: calculateUsageLimit(env.GROQ_REQUESTS_PER_MINUTE, percentage),
    groqRequestsPerDay: calculateUsageLimit(env.GROQ_REQUESTS_PER_DAY, percentage),
    groqTokensPerMinute: calculateUsageLimit(env.GROQ_TOKENS_PER_MINUTE, percentage),
    groqTokensPerDay: calculateUsageLimit(env.GROQ_TOKENS_PER_DAY, percentage),
    cloudflareNeuronsPerDay: calculateUsageLimit(env.CLOUDFLARE_NEURONS_PER_DAY, percentage),
    groqTranscriptionRequestsPerMinute: calculateUsageLimit(
      env.GROQ_TRANSCRIPTION_REQUESTS_PER_MINUTE,
      percentage,
    ),
    groqTranscriptionRequestsPerDay: calculateUsageLimit(
      env.GROQ_TRANSCRIPTION_REQUESTS_PER_DAY,
      percentage,
    ),
    groqAudioSecondsPerHour: calculateUsageLimit(env.GROQ_AUDIO_SECONDS_PER_HOUR, percentage),
    groqAudioSecondsPerDay: calculateUsageLimit(env.GROQ_AUDIO_SECONDS_PER_DAY, percentage),
  };

  function calculateUnits(provider: AiProvider, inputTokens: number, outputTokens: number): number {
    if (provider === 'groq') {
      return inputTokens + outputTokens;
    }

    const neurons =
      (inputTokens * env.CLOUDFLARE_INPUT_NEURONS_PER_MILLION_TOKENS +
        outputTokens * env.CLOUDFLARE_OUTPUT_NEURONS_PER_MILLION_TOKENS) /
      ONE_MILLION;

    return Math.max(1, Math.ceil(neurons));
  }

  async function reserve(
    provider: AiProvider,
    messages: AiMessage[],
  ): Promise<UsageReservation | null> {
    const scope: AiUsageScope = provider === 'groq' ? 'groq_text' : 'cloudflare';

    const estimatedUnits = calculateUnits(
      provider,
      estimateInputTokens(messages),
      env.AI_MAX_OUTPUT_TOKENS,
    );

    const reservationId = await store.reserve(scope, (entries, timestamp) => {
      const dailyEntries = getDailyEntries(entries, timestamp);

      if (provider === 'groq') {
        const minuteEntries = entries.filter((entry) => entry.timestamp > timestamp - MINUTE_MS);

        if (
          minuteEntries.length >= limits.groqRequestsPerMinute ||
          dailyEntries.length >= limits.groqRequestsPerDay ||
          sumUnits(minuteEntries) + estimatedUnits > limits.groqTokensPerMinute ||
          sumUnits(dailyEntries) + estimatedUnits > limits.groqTokensPerDay
        ) {
          return null;
        }
      } else if (sumUnits(dailyEntries) + estimatedUnits > limits.cloudflareNeuronsPerDay) {
        return null;
      }

      return estimatedUnits;
    });

    if (reservationId === null) {
      return null;
    }

    let settled = false;

    return {
      async settle(usage) {
        if (settled) {
          return;
        }

        settled = true;

        if (usage) {
          const units = calculateUnits(provider, usage.inputTokens, usage.outputTokens);

          await store.settle(scope, reservationId, units);
        }
      },
    };
  }

  async function reserveImage(): Promise<boolean> {
    const estimatedUnits = env.CLOUDFLARE_IMAGE_NEURONS_PER_REQUEST;

    const reservationId = await store.reserve('cloudflare', (entries, timestamp) => {
      const dailyEntries = getDailyEntries(entries, timestamp);

      if (sumUnits(dailyEntries) + estimatedUnits > limits.cloudflareNeuronsPerDay) {
        return null;
      }

      return estimatedUnits;
    });

    return reservationId !== null;
  }

  async function reserveTranscription(durationSeconds: number): Promise<boolean> {
    if (
      !Number.isFinite(durationSeconds) ||
      durationSeconds <= 0 ||
      durationSeconds > env.AUDIO_MAX_DURATION_SECONDS
    ) {
      return false;
    }

    const reservedSeconds = Math.max(MIN_AUDIO_SECONDS, Math.ceil(durationSeconds));

    const reservationId = await store.reserve('groq_transcription', (entries, timestamp) => {
      const minuteEntries = entries.filter((entry) => entry.timestamp > timestamp - MINUTE_MS);

      const hourlyEntries = entries.filter((entry) => entry.timestamp > timestamp - HOUR_MS);

      const dailyEntries = getDailyEntries(entries, timestamp);

      if (
        minuteEntries.length >= limits.groqTranscriptionRequestsPerMinute ||
        dailyEntries.length >= limits.groqTranscriptionRequestsPerDay ||
        sumUnits(hourlyEntries) + reservedSeconds > limits.groqAudioSecondsPerHour ||
        sumUnits(dailyEntries) + reservedSeconds > limits.groqAudioSecondsPerDay
      ) {
        return null;
      }

      return reservedSeconds;
    });

    return reservationId !== null;
  }

  return {
    reserve,
    reserveTranscription,
    reserveImage,
  };
}
