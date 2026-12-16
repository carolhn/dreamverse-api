import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { parseAiEnv } from '../../config/env.js';
import { AiProviderError } from '../../errors/ai-provider-error.js';

import type { AiMessage } from '../../types/ai.types.js';

import { generateWithCloudflare } from '../cloudflare.service.js';
import { generateWithGroq } from '../groq.service.js';

describe('AI providers', () => {
  const env = parseAiEnv({
    GROQ_API_KEY: 'test-groq-key',
    CLOUDFLARE_ACCOUNT_ID: 'test-account-id',
    CLOUDFLARE_API_TOKEN: 'test-cloudflare-token',
  });

  const messages: AiMessage[] = [
    {
      role: 'user',
      content: 'I dreamed that I was flying.',
    },
  ];

  const completion = {
    choices: [
      {
        message: {
          content: 'A fictional dream interpretation.',
        },
      },
    ],
    usage: {
      prompt_tokens: 100,
      completion_tokens: 200,
    },
  };

  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('should generate a response using Groq', async () => {
    fetchMock.mockResolvedValueOnce(Response.json(completion));

    const result = await generateWithGroq(messages, env);

    expect(result).toEqual({
      provider: 'groq',
      model: env.GROQ_MODEL,
      content: 'A fictional dream interpretation.',
      usage: {
        inputTokens: 100,
        outputTokens: 200,
        totalTokens: 300,
      },
    });

    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.groq.com/openai/v1/chat/completions',
      expect.objectContaining({
        method: 'POST',
        headers: {
          Authorization: 'Bearer test-groq-key',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: env.GROQ_MODEL,
          messages,
          max_completion_tokens: env.AI_MAX_OUTPUT_TOKENS,
        }),
        signal: expect.any(AbortSignal),
      }),
    );
  });

  it('should generate a response using Cloudflare', async () => {
    fetchMock.mockResolvedValueOnce(Response.json(completion));

    const result = await generateWithCloudflare(messages, env);

    expect(result).toEqual({
      provider: 'cloudflare',
      model: env.CLOUDFLARE_MODEL,
      content: 'A fictional dream interpretation.',
      usage: {
        inputTokens: 100,
        outputTokens: 200,
        totalTokens: 300,
      },
    });

    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.cloudflare.com/client/v4/accounts/test-account-id/ai/v1/chat/completions',
      expect.objectContaining({
        method: 'POST',
        headers: {
          Authorization: 'Bearer test-cloudflare-token',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: env.CLOUDFLARE_MODEL,
          messages,
          max_tokens: env.AI_MAX_OUTPUT_TOKENS,
        }),
        signal: expect.any(AbortSignal),
      }),
    );
  });

  it.each([400, 401, 403, 408, 429, 500, 503])('should handle HTTP status %s', async (status) => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status }));

    await expect(generateWithGroq(messages, env)).rejects.toMatchObject({
      name: 'AiProviderError',
      provider: 'groq',
      type: 'http',
      statusCode: status,
    });
  });

  it('should handle network failures', async () => {
    fetchMock.mockRejectedValueOnce(new Error('Network failure'));

    await expect(generateWithGroq(messages, env)).rejects.toMatchObject({
      provider: 'groq',
      type: 'network',
    });
  });

  it('should handle request timeouts', async () => {
    vi.spyOn(AbortSignal, 'timeout').mockReturnValue(AbortSignal.abort());

    fetchMock.mockRejectedValueOnce(new Error('Request aborted'));

    await expect(generateWithGroq(messages, env)).rejects.toMatchObject({
      provider: 'groq',
      type: 'timeout',
    });
  });

  it('should reject invalid JSON responses', async () => {
    fetchMock.mockResolvedValueOnce(new Response('invalid-json', { status: 200 }));

    await expect(generateWithGroq(messages, env)).rejects.toMatchObject({
      type: 'invalid_response',
    });
  });

  it.each(['', '   ', null, 123])('should reject invalid response content: %s', async (content) => {
    fetchMock.mockResolvedValueOnce(
      Response.json({
        choices: [
          {
            message: { content },
          },
        ],
      }),
    );

    await expect(generateWithGroq(messages, env)).rejects.toBeInstanceOf(AiProviderError);
  });

  it('should support responses without usage information', async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({
        choices: completion.choices,
      }),
    );

    const result = await generateWithGroq(messages, env);

    expect(result.usage).toBeNull();
  });

  it('should reject invalid token usage information', async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({
        ...completion,
        usage: {
          prompt_tokens: -10,
          completion_tokens: 200,
        },
      }),
    );

    const result = await generateWithGroq(messages, env);

    expect(result.usage).toBeNull();
  });
});
