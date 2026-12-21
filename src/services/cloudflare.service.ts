import type { AiEnv } from '../config/env.js';
import { AiProviderError } from '../errors/ai-provider-error.js';

import type { AiImageResponse, AiMessage, AiResponse } from '../types/ai.types.js';

import { requestChatCompletion } from './ai-provider.service.js';

const IMAGE_STEPS = 4;

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

const MAX_BASE64_LENGTH = 4 * Math.ceil(MAX_IMAGE_BYTES / 3);

const JPEG_SIGNATURE = Buffer.from([0xff, 0xd8, 0xff]);

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

interface CloudflareImageResponse {
  success?: boolean;

  result?: {
    image?: unknown;
  };
}

export async function generateWithCloudflare(
  messages: AiMessage[],
  env: AiEnv,
): Promise<AiResponse> {
  const accountId = encodeURIComponent(env.CLOUDFLARE_ACCOUNT_ID);

  const url = `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/v1/chat/completions`;

  return requestChatCompletion({
    provider: 'cloudflare',
    url,
    apiKey: env.CLOUDFLARE_API_TOKEN,
    model: env.CLOUDFLARE_MODEL,
    timeout: env.AI_REQUEST_TIMEOUT_MS,
    body: {
      model: env.CLOUDFLARE_MODEL,
      messages,
      max_tokens: env.AI_MAX_OUTPUT_TOKENS,
    },
  });
}

function detectImageMimeType(buffer: Buffer): AiImageResponse['mimeType'] {
  if (buffer.subarray(0, JPEG_SIGNATURE.length).equals(JPEG_SIGNATURE)) {
    return 'image/jpeg';
  }

  if (buffer.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)) {
    return 'image/png';
  }

  throw new AiProviderError('cloudflare', 'invalid_response');
}

export async function generateImageWithCloudflare(
  prompt: string,
  env: AiEnv,
): Promise<AiImageResponse> {
  const accountId = encodeURIComponent(env.CLOUDFLARE_ACCOUNT_ID);

  const model = env.CLOUDFLARE_IMAGE_MODEL;

  const url = `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${model}`;

  const signal = AbortSignal.timeout(env.CLOUDFLARE_IMAGE_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.CLOUDFLARE_API_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        prompt,
        steps: IMAGE_STEPS,
      }),
      signal,
    });

    if (!response.ok) {
      throw new AiProviderError('cloudflare', 'http', response.status);
    }

    let data: CloudflareImageResponse | null;

    try {
      data = (await response.json()) as CloudflareImageResponse;
    } catch {
      throw new AiProviderError('cloudflare', signal.aborted ? 'timeout' : 'invalid_response');
    }

    const image = data?.result?.image;

    if (
      data?.success !== true ||
      typeof image !== 'string' ||
      image.length === 0 ||
      image.length > MAX_BASE64_LENGTH
    ) {
      throw new AiProviderError('cloudflare', 'invalid_response');
    }

    const buffer = Buffer.from(image, 'base64');

    if (
      buffer.length === 0 ||
      buffer.length > MAX_IMAGE_BYTES ||
      buffer.toString('base64') !== image
    ) {
      throw new AiProviderError('cloudflare', 'invalid_response');
    }

    const mimeType = detectImageMimeType(buffer);

    return {
      provider: 'cloudflare',
      model,
      buffer,
      mimeType,
    };
  } catch (error) {
    if (error instanceof AiProviderError) {
      throw error;
    }

    throw new AiProviderError('cloudflare', signal.aborted ? 'timeout' : 'network');
  }
}
