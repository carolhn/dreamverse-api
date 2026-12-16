import { AiProviderError } from '../errors/ai-provider-error.js';

import type { AiProvider, AiResponse } from '../types/ai.types.js';

interface RequestOptions {
  provider: AiProvider;
  url: string;
  apiKey: string;
  model: string;
  timeout: number;
  body: Record<string, unknown>;
}

interface CompletionResponse {
  choices?: {
    message?: {
      content?: unknown;
    };
  }[];

  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
  };
}

export async function requestChatCompletion(options: RequestOptions): Promise<AiResponse> {
  const signal = AbortSignal.timeout(options.timeout);

  try {
    const response = await fetch(options.url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${options.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(options.body),
      signal,
    });

    if (!response.ok) {
      throw new AiProviderError(options.provider, 'http', response.status);
    }

    let data: CompletionResponse;

    try {
      data = (await response.json()) as CompletionResponse;
    } catch {
      throw new AiProviderError(options.provider, signal.aborted ? 'timeout' : 'invalid_response');
    }

    const content = data?.choices?.[0]?.message?.content;

    if (typeof content !== 'string' || !content.trim()) {
      throw new AiProviderError(options.provider, 'invalid_response');
    }

    const inputTokens = data.usage?.prompt_tokens;
    const outputTokens = data.usage?.completion_tokens;

    const usage =
      typeof inputTokens === 'number' &&
      Number.isSafeInteger(inputTokens) &&
      inputTokens >= 0 &&
      typeof outputTokens === 'number' &&
      Number.isSafeInteger(outputTokens) &&
      outputTokens >= 0
        ? {
            inputTokens,
            outputTokens,
            totalTokens: inputTokens + outputTokens,
          }
        : null;

    return {
      provider: options.provider,
      model: options.model,
      content: content.trim(),
      usage,
    };
  } catch (error) {
    if (error instanceof AiProviderError) {
      throw error;
    }

    throw new AiProviderError(options.provider, signal.aborted ? 'timeout' : 'network');
  }
}
