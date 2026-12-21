import { AiProviderError } from '../errors/ai-provider-error.js';
import { AppError } from '../errors/app-error.js';
import { transcribeWithGroq } from './groq.service.js';
import type { AiEnv } from '../config/env.js';
import type { AiAudioInput } from '../types/ai.types.js';
import type { createAiUsageService } from './ai-usage.service.js';

type AiUsageService = Pick<ReturnType<typeof createAiUsageService>, 'reserveTranscription'>;

export function createTranscriptionService(env: AiEnv, usageService: AiUsageService) {
  async function transcribe(
    audio: AiAudioInput,
    durationSeconds: number,
  ): Promise<{ text: string }> {
    if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
      throw new AppError('Invalid audio duration.', 400, 'INVALID_AUDIO_DURATION');
    }

    if (durationSeconds > env.AUDIO_MAX_DURATION_SECONDS) {
      throw new AppError(
        'Audio exceeds the maximum allowed duration.',
        400,
        'AUDIO_DURATION_EXCEEDED',
      );
    }

    const reserved = await usageService.reserveTranscription(durationSeconds);

    if (!reserved) {
      throw new AppError(
        'Transcription usage limit exceeded. Please try again later.',
        429,
        'TRANSCRIPTION_USAGE_LIMIT_EXCEEDED',
      );
    }

    try {
      const text = await transcribeWithGroq(audio, env);

      return { text };
    } catch (error) {
      if (!(error instanceof AiProviderError)) {
        throw error;
      }

      if (error.statusCode === 429) {
        throw new AppError(
          'Transcription usage limit exceeded. Please try again later.',
          429,
          'TRANSCRIPTION_USAGE_LIMIT_EXCEEDED',
        );
      }

      if (error.type === 'invalid_response') {
        throw new AppError(
          'Unable to generate a valid transcription.',
          502,
          'INVALID_TRANSCRIPTION_RESPONSE',
        );
      }

      throw new AppError(
        'Transcription service is temporarily unavailable.',
        503,
        'TRANSCRIPTION_SERVICE_UNAVAILABLE',
      );
    }
  }

  return {
    transcribe,
  };
}
