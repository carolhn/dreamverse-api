import type { AiEnv } from '../config/env.js';
import type { AiMessage, AiResponse } from '../types/ai.types.js';

import { requestChatCompletion } from './ai-provider.service.js';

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
