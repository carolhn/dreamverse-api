import type { AiEnv } from '../config/env.js';
import type { AiMessage, AiProvider, AiUsage } from '../types/ai.types.js';

const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;
const ONE_MILLION = 1_000_000;

interface UsageEntry {
  provider: AiProvider;
  timestamp: number;
  units: number;
}

interface UsageReservation {
  settle: (usage: AiUsage | null) => void;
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

  const percentage = env.AI_USAGE_LIMIT_PERCENTAGE;

  const limits = {
    groqRequestsPerMinute: calculateUsageLimit(env.GROQ_REQUESTS_PER_MINUTE, percentage),
    groqRequestsPerDay: calculateUsageLimit(env.GROQ_REQUESTS_PER_DAY, percentage),
    groqTokensPerMinute: calculateUsageLimit(env.GROQ_TOKENS_PER_MINUTE, percentage),
    groqTokensPerDay: calculateUsageLimit(env.GROQ_TOKENS_PER_DAY, percentage),
    cloudflareNeuronsPerDay: calculateUsageLimit(env.CLOUDFLARE_NEURONS_PER_DAY, percentage),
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

  return {
    reserve,
  };
}
