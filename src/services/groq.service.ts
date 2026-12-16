import type { AiEnv } from '../config/env.js';
import type { AiMessage, AiResponse } from '../types/ai.types.js';

import { requestChatCompletion } from './ai-provider.service.js';

const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';

export async function generateWithGroq(messages: AiMessage[], env: AiEnv): Promise<AiResponse> {
  return requestChatCompletion({
    provider: 'groq',
    url: GROQ_URL,
    apiKey: env.GROQ_API_KEY,
    model: env.GROQ_MODEL,
    timeout: env.AI_REQUEST_TIMEOUT_MS,
    body: {
      model: env.GROQ_MODEL,
      messages,
      max_completion_tokens: env.AI_MAX_OUTPUT_TOKENS,
    },
  });
}
