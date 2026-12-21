import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { parseAiEnv } from '../../config/env.js';
import { AiProviderError } from '../../errors/ai-provider-error.js';

import type { AiMessage } from '../../types/ai.types.js';

import { generateImageWithCloudflare, generateWithCloudflare } from '../cloudflare.service.js';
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

  describe('Cloudflare image generation', () => {
    const prompt = 'A surreal dream of flying above the clouds.';

    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0xff, 0xd9]);

    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

    it.each([
      { buffer: jpeg, mimeType: 'image/jpeg' },
      { buffer: png, mimeType: 'image/png' },
    ])('should generate a $mimeType image', async ({ buffer, mimeType }) => {
      fetchMock.mockResolvedValueOnce(
        Response.json({
          success: true,
          result: {
            image: buffer.toString('base64'),
          },
        }),
      );

      const result = await generateImageWithCloudflare(prompt, env);

      expect(result).toEqual({
        provider: 'cloudflare',
        model: env.CLOUDFLARE_IMAGE_MODEL,
        buffer,
        mimeType,
      });

      expect(fetchMock).toHaveBeenCalledWith(
        `https://api.cloudflare.com/client/v4/accounts/test-account-id/ai/run/${env.CLOUDFLARE_IMAGE_MODEL}`,
        expect.objectContaining({
          method: 'POST',
          headers: {
            Authorization: 'Bearer test-cloudflare-token',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            prompt,
            steps: 4,
          }),
          signal: expect.any(AbortSignal),
        }),
      );
    });

    it('should use the configured image generation timeout', async () => {
      const timeoutSpy = vi.spyOn(AbortSignal, 'timeout');

      fetchMock.mockResolvedValueOnce(
        Response.json({
          success: true,
          result: {
            image: jpeg.toString('base64'),
          },
        }),
      );

      await generateImageWithCloudflare(prompt, env);

      expect(timeoutSpy).toHaveBeenCalledWith(env.CLOUDFLARE_IMAGE_TIMEOUT_MS);
    });

    it.each([400, 401, 403, 408, 429, 500, 503])(
      'should handle image generation HTTP status %s',
      async (status) => {
        fetchMock.mockResolvedValueOnce(new Response(null, { status }));

        await expect(generateImageWithCloudflare(prompt, env)).rejects.toMatchObject({
          name: 'AiProviderError',
          provider: 'cloudflare',
          type: 'http',
          statusCode: status,
        });
      },
    );

    it('should handle network failures', async () => {
      fetchMock.mockRejectedValueOnce(new Error('Network failure'));

      await expect(generateImageWithCloudflare(prompt, env)).rejects.toMatchObject({
        provider: 'cloudflare',
        type: 'network',
      });
    });

    it('should handle image generation timeouts', async () => {
      vi.spyOn(AbortSignal, 'timeout').mockReturnValue(AbortSignal.abort());

      fetchMock.mockRejectedValueOnce(new Error('Request aborted'));

      await expect(generateImageWithCloudflare(prompt, env)).rejects.toMatchObject({
        provider: 'cloudflare',
        type: 'timeout',
      });
    });

    it('should reject invalid JSON responses', async () => {
      fetchMock.mockResolvedValueOnce(new Response('invalid-json', { status: 200 }));

      await expect(generateImageWithCloudflare(prompt, env)).rejects.toMatchObject({
        provider: 'cloudflare',
        type: 'invalid_response',
      });
    });

    it('should handle timeouts while reading the response', async () => {
      vi.spyOn(AbortSignal, 'timeout').mockReturnValue(AbortSignal.abort());

      const response = Response.json({
        success: true,
      });

      vi.spyOn(response, 'json').mockRejectedValueOnce(new Error('Request aborted'));

      fetchMock.mockResolvedValueOnce(response);

      await expect(generateImageWithCloudflare(prompt, env)).rejects.toMatchObject({
        provider: 'cloudflare',
        type: 'timeout',
      });
    });

    it.each([
      {
        name: 'null response',
        body: null,
      },
      {
        name: 'unsuccessful generation',
        body: {
          success: false,
        },
      },
      {
        name: 'missing result',
        body: {
          success: true,
        },
      },
      {
        name: 'missing image',
        body: {
          success: true,
          result: {},
        },
      },
      {
        name: 'empty image',
        body: {
          success: true,
          result: {
            image: '',
          },
        },
      },
      {
        name: 'non-string image',
        body: {
          success: true,
          result: {
            image: 123,
          },
        },
      },
      {
        name: 'invalid base64',
        body: {
          success: true,
          result: {
            image: 'YWJj!!',
          },
        },
      },
      {
        name: 'empty decoded buffer',
        body: {
          success: true,
          result: {
            image: '!!!!',
          },
        },
      },
      {
        name: 'unsupported image format',
        body: {
          success: true,
          result: {
            image: Buffer.from('invalid-image').toString('base64'),
          },
        },
      },
    ])('should reject $name', async ({ body }) => {
      fetchMock.mockResolvedValueOnce(Response.json(body));

      await expect(generateImageWithCloudflare(prompt, env)).rejects.toMatchObject({
        provider: 'cloudflare',
        type: 'invalid_response',
      });
    });

    it('should reject an oversized base64 response', async () => {
      const image = 'A'.repeat(4 * Math.ceil((5 * 1024 * 1024) / 3) + 4);

      fetchMock.mockResolvedValueOnce(
        Response.json({
          success: true,
          result: {
            image,
          },
        }),
      );

      await expect(generateImageWithCloudflare(prompt, env)).rejects.toMatchObject({
        type: 'invalid_response',
      });
    });

    it('should reject decoded images exceeding the maximum file size', async () => {
      const buffer = Buffer.alloc(5 * 1024 * 1024 + 1);

      fetchMock.mockResolvedValueOnce(
        Response.json({
          success: true,
          result: {
            image: buffer.toString('base64'),
          },
        }),
      );

      await expect(generateImageWithCloudflare(prompt, env)).rejects.toMatchObject({
        type: 'invalid_response',
      });
    });
  });
});
