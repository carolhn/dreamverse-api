import type { AiEnv } from '../config/env.js';
import type { AiMessage, AiResponse } from '../types/ai.types.js';

import { AiProviderError } from '../errors/ai-provider-error.js';
import { AppError } from '../errors/app-error.js';

import { createAiUsageService } from './ai-usage.service.js';
import { generateWithCloudflare } from './cloudflare.service.js';
import { generateWithGroq } from './groq.service.js';

function canFallback(error: AiProviderError): boolean {
  if (error.type === 'timeout' || error.type === 'network' || error.type === 'invalid_response') {
    return true;
  }

  const status = error.statusCode;

  return (
    error.type === 'http' &&
    status !== undefined &&
    (status === 408 || status === 429 || status >= 500)
  );
}

function validateMessages(messages: AiMessage[], maxInputChars: number): void {
  if (!messages.length || messages.some((message) => !message.content.trim())) {
    throw new AppError('AI messages must not be empty.', 400, 'INVALID_AI_MESSAGES');
  }

  const totalChars = messages.reduce((total, message) => total + message.content.length, 0);

  if (totalChars > maxInputChars) {
    throw new AppError(
      'AI input exceeds the maximum allowed length.',
      400,
      'AI_INPUT_LIMIT_EXCEEDED',
    );
  }
}

export function createAiService(env: AiEnv) {
  const usageService = createAiUsageService(env);

  const providers = [
    {
      name: 'groq',
      generate: generateWithGroq,
    },
    {
      name: 'cloudflare',
      generate: generateWithCloudflare,
    },
  ] as const;

  async function generate(messages: AiMessage[]): Promise<AiResponse> {
    validateMessages(messages, env.AI_MAX_INPUT_CHARS);

    let providerUnavailable = false;

    for (const provider of providers) {
      const reservation = usageService.reserve(provider.name, messages);

      if (!reservation) {
        continue;
      }

      try {
        const response = await provider.generate(messages, env);

        reservation.settle(response.usage);

        return response;
      } catch (error) {
        reservation.settle(null);

        if (!(error instanceof AiProviderError)) {
          throw error;
        }

        if (!canFallback(error)) {
          throw new AppError('AI provider request failed.', 503, 'AI_PROVIDER_ERROR');
        }

        if (error.statusCode !== 429) {
          providerUnavailable = true;
        }
      }
    }

    if (providerUnavailable) {
      throw new AppError(
        'AI service is temporarily unavailable. Please try again later.',
        503,
        'AI_SERVICE_UNAVAILABLE',
      );
    }

    throw new AppError(
      'AI usage limit exceeded. Please try again later.',
      429,
      'AI_USAGE_LIMIT_EXCEEDED',
    );
  }

  return {
    generate,
  };
}
