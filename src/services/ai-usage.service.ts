import type { AiEnv } from '../config/env.js';
import type { AiMessage, AiProvider, AiUsage } from '../types/ai.types.js';

const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
const ONE_MILLION = 1_000_000;

const MIN_AUDIO_SECONDS = 10;

interface UsageEntry {
  provider: AiProvider;
  timestamp: number;
  units: number;
}

interface UsageReservation {
  settle: (usage: AiUsage | null) => void;
}

interface TranscriptionUsageEntry {
  timestamp: number;
  seconds: number;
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

export function createAiUsageService(env: AiEnv, now: () => number = Date.now) {
  let entries: UsageEntry[] = [];
  let transcriptionEntries: TranscriptionUsageEntry[] = [];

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

  function sumUnits(items: UsageEntry[]): number {
    return items.reduce((total, entry) => total + entry.units, 0);
  }

  function reserve(provider: AiProvider, messages: AiMessage[]): UsageReservation | null {
    const timestamp = now();

    const minuteStart = timestamp - MINUTE_MS;
    const dayStart = Math.floor(timestamp / DAY_MS) * DAY_MS;

    entries = entries.filter(
      (entry) => entry.timestamp >= dayStart || entry.timestamp > minuteStart,
    );

    const dailyEntries = entries.filter(
      (entry) => entry.provider === provider && entry.timestamp >= dayStart,
    );

    const estimatedUnits = calculateUnits(
      provider,
      estimateInputTokens(messages),
      env.AI_MAX_OUTPUT_TOKENS,
    );

    if (provider === 'groq') {
      const minuteEntries = entries.filter(
        (entry) => entry.provider === provider && entry.timestamp > minuteStart,
      );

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

    const entry: UsageEntry = {
      provider,
      timestamp,
      units: estimatedUnits,
    };

    entries.push(entry);

    let settled = false;

    return {
      settle(usage) {
        if (settled) {
          return;
        }

        settled = true;

        if (usage) {
          entry.units = calculateUnits(provider, usage.inputTokens, usage.outputTokens);
        }
      },
    };
  }

  function reserveImage(): boolean {
    const timestamp = now();

    const minuteStart = timestamp - MINUTE_MS;
    const dayStart = Math.floor(timestamp / DAY_MS) * DAY_MS;

    entries = entries.filter(
      (entry) => entry.timestamp >= dayStart || entry.timestamp > minuteStart,
    );

    const dailyEntries = entries.filter(
      (entry) => entry.provider === 'cloudflare' && entry.timestamp >= dayStart,
    );

    const estimatedUnits = env.CLOUDFLARE_IMAGE_NEURONS_PER_REQUEST;

    if (sumUnits(dailyEntries) + estimatedUnits > limits.cloudflareNeuronsPerDay) {
      return false;
    }

    entries.push({
      provider: 'cloudflare',
      timestamp,
      units: estimatedUnits,
    });

    return true;
  }

  function reserveTranscription(durationSeconds: number): boolean {
    if (
      !Number.isFinite(durationSeconds) ||
      durationSeconds <= 0 ||
      durationSeconds > env.AUDIO_MAX_DURATION_SECONDS
    ) {
      return false;
    }

    const timestamp = now();

    const minuteStart = timestamp - MINUTE_MS;
    const hourStart = timestamp - HOUR_MS;
    const dayStart = Math.floor(timestamp / DAY_MS) * DAY_MS;

    transcriptionEntries = transcriptionEntries.filter(
      (entry) => entry.timestamp >= dayStart || entry.timestamp > hourStart,
    );

    const minuteEntries = transcriptionEntries.filter((entry) => entry.timestamp > minuteStart);

    const hourlyEntries = transcriptionEntries.filter((entry) => entry.timestamp > hourStart);

    const dailyEntries = transcriptionEntries.filter((entry) => entry.timestamp >= dayStart);

    const reservedSeconds = Math.max(MIN_AUDIO_SECONDS, Math.ceil(durationSeconds));

    const hourlySeconds = hourlyEntries.reduce((total, entry) => total + entry.seconds, 0);

    const dailySeconds = dailyEntries.reduce((total, entry) => total + entry.seconds, 0);

    if (
      minuteEntries.length >= limits.groqTranscriptionRequestsPerMinute ||
      dailyEntries.length >= limits.groqTranscriptionRequestsPerDay ||
      hourlySeconds + reservedSeconds > limits.groqAudioSecondsPerHour ||
      dailySeconds + reservedSeconds > limits.groqAudioSecondsPerDay
    ) {
      return false;
    }

    transcriptionEntries.push({
      timestamp,
      seconds: reservedSeconds,
    });

    return true;
  }

  return {
    reserve,
    reserveTranscription,
    reserveImage,
  };
}
