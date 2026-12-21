import { AiProviderError } from '../errors/ai-provider-error.js';
import { AppError } from '../errors/app-error.js';
import { generateImageWithCloudflare } from './cloudflare.service.js';
import type { AiEnv } from '../config/env.js';
import type { ImageGenerationInput } from '../schemas/image.schemas.js';
import type { AiImageResponse } from '../types/ai.types.js';
import type { createAiUsageService } from './ai-usage.service.js';

type AiUsageService = Pick<ReturnType<typeof createAiUsageService>, 'reserveImage'>;

const MAX_DREAM_CONTEXT_CHARS = 1200;
const MAX_CONVERSATION_CONTEXT_CHARS = 500;

function buildImagePrompt(input: ImageGenerationInput): string {
  const dream = input.content.slice(0, MAX_DREAM_CONTEXT_CHARS);

  const context = input.history
    .filter((message) => message.role === 'user')
    .map((message) => message.content)
    .join('\n')
    .slice(-MAX_CONVERSATION_CONTEXT_CHARS);

  return [
    'Create a surreal and ethereal illustration of the dream.',
    'Focus on the described visual elements and atmosphere.',
    'Dreamlike digital art, cinematic lighting, symbolic composition.',
    'No text, letters or watermarks.',
    `Dream: ${dream}`,
    `Additional context: ${context || 'No additional details.'}`,
  ].join('\n');
}

export function createImageService(env: AiEnv, usageService: AiUsageService) {
  async function generate(input: ImageGenerationInput): Promise<AiImageResponse> {
    const prompt = buildImagePrompt(input);

    if (!(await usageService.reserveImage())) {
      throw new AppError(
        'Image generation usage limit exceeded. Please try again later.',
        429,
        'IMAGE_USAGE_LIMIT_EXCEEDED',
      );
    }

    try {
      return await generateImageWithCloudflare(prompt, env);
    } catch (error) {
      if (!(error instanceof AiProviderError)) {
        throw error;
      }

      if (error.statusCode === 429) {
        throw new AppError(
          'Image generation usage limit exceeded. Please try again later.',
          429,
          'IMAGE_USAGE_LIMIT_EXCEEDED',
        );
      }

      if (error.type === 'invalid_response') {
        throw new AppError(
          'Unable to generate a valid dream image.',
          502,
          'INVALID_IMAGE_RESPONSE',
        );
      }

      throw new AppError(
        'Image generation service is temporarily unavailable.',
        503,
        'IMAGE_SERVICE_UNAVAILABLE',
      );
    }
  }

  return {
    generate,
  };
}
