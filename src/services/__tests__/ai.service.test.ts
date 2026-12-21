import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryAiUsageStore } from '../../__tests__/helpers/ai-usage-store.js';
import { parseAiEnv } from '../../config/env.js';
import { AiProviderError } from '../../errors/ai-provider-error.js';
import { AppError } from '../../errors/app-error.js';
import { createAiUsageService } from '../ai-usage.service.js';
import { createAiService } from '../ai.service.js';
import { generateWithCloudflare } from '../cloudflare.service.js';
import { generateWithGroq } from '../groq.service.js';
import type { AiEnv } from '../../config/env.js';
import type { AiMessage, AiResponse } from '../../types/ai.types.js';

vi.mock('../groq.service.js', () => ({
  generateWithGroq: vi.fn(),
}));

vi.mock('../cloudflare.service.js', () => ({
  generateWithCloudflare: vi.fn(),
}));

describe('AI Service', () => {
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

  const groqResponse: AiResponse = {
    provider: 'groq',
    model: env.GROQ_MODEL,
    content: 'A fictional dream interpretation.',
    usage: {
      inputTokens: 100,
      outputTokens: 200,
      totalTokens: 300,
    },
  };

  const cloudflareResponse: AiResponse = {
    ...groqResponse,
    provider: 'cloudflare',
    model: env.CLOUDFLARE_MODEL,
  };

  const groqMock = vi.mocked(generateWithGroq);
  const cloudflareMock = vi.mocked(generateWithCloudflare);

  beforeEach(() => {
    vi.resetAllMocks();
  });

  function createService(overrides: Partial<AiEnv> = {}) {
    const configuration = {
      ...env,
      ...overrides,
    };

    const usageStore = createMemoryAiUsageStore();

    const usageService = createAiUsageService(configuration, usageStore);

    return createAiService(configuration, usageService);
  }

  describe('Primary provider', () => {
    it('should generate a response using Groq', async () => {
      groqMock.mockResolvedValueOnce(groqResponse);

      const service = createService();

      await expect(service.generate(messages)).resolves.toEqual(groqResponse);

      expect(groqMock).toHaveBeenCalledWith(messages, env);
      expect(cloudflareMock).not.toHaveBeenCalled();
    });

    it('should support responses without usage information', async () => {
      const response = {
        ...groqResponse,
        usage: null,
      };

      groqMock.mockResolvedValueOnce(response);

      const service = createService();

      await expect(service.generate(messages)).resolves.toEqual(response);

      expect(cloudflareMock).not.toHaveBeenCalled();
    });
  });

  describe('Provider fallback', () => {
    it.each([408, 429, 500, 502, 503, 504])(
      'should fallback to Cloudflare when Groq returns HTTP %s',
      async (status) => {
        groqMock.mockRejectedValueOnce(new AiProviderError('groq', 'http', status));

        cloudflareMock.mockResolvedValueOnce(cloudflareResponse);

        const service = createService();

        await expect(service.generate(messages)).resolves.toEqual(cloudflareResponse);

        expect(groqMock).toHaveBeenCalledTimes(1);
        expect(cloudflareMock).toHaveBeenCalledWith(messages, env);
      },
    );

    it.each(['timeout', 'network', 'invalid_response'] as const)(
      'should fallback to Cloudflare on %s',
      async (type) => {
        groqMock.mockRejectedValueOnce(new AiProviderError('groq', type));

        cloudflareMock.mockResolvedValueOnce(cloudflareResponse);

        const service = createService();

        await expect(service.generate(messages)).resolves.toEqual(cloudflareResponse);

        expect(cloudflareMock).toHaveBeenCalledTimes(1);
      },
    );

    it.each([400, 401, 403, 404])(
      'should not fallback when Groq returns HTTP %s',
      async (status) => {
        groqMock.mockRejectedValueOnce(new AiProviderError('groq', 'http', status));

        const service = createService();

        await expect(service.generate(messages)).rejects.toMatchObject({
          statusCode: 503,
          code: 'AI_PROVIDER_ERROR',
        });

        expect(cloudflareMock).not.toHaveBeenCalled();
      },
    );

    it('should not fallback on unexpected errors', async () => {
      const error = new Error('Unexpected error');

      groqMock.mockRejectedValueOnce(error);

      const service = createService();

      await expect(service.generate(messages)).rejects.toBe(error);

      expect(cloudflareMock).not.toHaveBeenCalled();
    });
  });

  describe('Usage limits', () => {
    it('should fallback when the Groq quota is exhausted', async () => {
      groqMock.mockResolvedValueOnce(groqResponse);
      cloudflareMock.mockResolvedValueOnce(cloudflareResponse);

      const service = createService({
        GROQ_REQUESTS_PER_MINUTE: 2,
      });

      await expect(service.generate(messages)).resolves.toEqual(groqResponse);

      await expect(service.generate(messages)).resolves.toEqual(cloudflareResponse);

      expect(groqMock).toHaveBeenCalledTimes(1);
      expect(cloudflareMock).toHaveBeenCalledTimes(1);
    });

    it('should retain reserved usage when a provider fails', async () => {
      groqMock.mockRejectedValueOnce(new AiProviderError('groq', 'http', 429));

      cloudflareMock.mockResolvedValue(cloudflareResponse);

      const service = createService({
        GROQ_REQUESTS_PER_MINUTE: 2,
      });

      await service.generate(messages);
      await service.generate(messages);

      expect(groqMock).toHaveBeenCalledTimes(1);
      expect(cloudflareMock).toHaveBeenCalledTimes(2);
    });

    it('should reject requests when both provider quotas are exhausted', async () => {
      const service = createService({
        GROQ_REQUESTS_PER_MINUTE: 1,
        CLOUDFLARE_NEURONS_PER_DAY: 1,
      });

      await expect(service.generate(messages)).rejects.toMatchObject({
        statusCode: 429,
        code: 'AI_USAGE_LIMIT_EXCEEDED',
      });

      expect(groqMock).not.toHaveBeenCalled();
      expect(cloudflareMock).not.toHaveBeenCalled();
    });

    it('should return 429 when both providers return rate limit errors', async () => {
      groqMock.mockRejectedValueOnce(new AiProviderError('groq', 'http', 429));

      cloudflareMock.mockRejectedValueOnce(new AiProviderError('cloudflare', 'http', 429));

      const service = createService();

      await expect(service.generate(messages)).rejects.toMatchObject({
        statusCode: 429,
        code: 'AI_USAGE_LIMIT_EXCEEDED',
      });
    });
  });

  describe('Provider unavailability', () => {
    it('should return 503 when both providers are unavailable', async () => {
      groqMock.mockRejectedValueOnce(new AiProviderError('groq', 'http', 503));

      cloudflareMock.mockRejectedValueOnce(new AiProviderError('cloudflare', 'network'));

      const service = createService();

      await expect(service.generate(messages)).rejects.toMatchObject({
        statusCode: 503,
        code: 'AI_SERVICE_UNAVAILABLE',
      });
    });

    it('should return 503 when Groq is unavailable and fallback quota is exhausted', async () => {
      groqMock.mockRejectedValueOnce(new AiProviderError('groq', 'timeout'));

      const service = createService({
        CLOUDFLARE_NEURONS_PER_DAY: 1,
      });

      await expect(service.generate(messages)).rejects.toMatchObject({
        statusCode: 503,
        code: 'AI_SERVICE_UNAVAILABLE',
      });

      expect(cloudflareMock).not.toHaveBeenCalled();
    });
  });

  describe('Message validation', () => {
    it('should reject an empty message list', async () => {
      const service = createService();

      await expect(service.generate([])).rejects.toMatchObject({
        statusCode: 400,
        code: 'INVALID_AI_MESSAGES',
      });

      expect(groqMock).not.toHaveBeenCalled();
    });

    it.each(['', '   '])('should reject empty message content', async (content) => {
      const service = createService();

      await expect(
        service.generate([
          {
            role: 'user',
            content,
          },
        ]),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: 'INVALID_AI_MESSAGES',
      });

      expect(groqMock).not.toHaveBeenCalled();
      expect(cloudflareMock).not.toHaveBeenCalled();
    });

    it('should reject messages exceeding the input limit', async () => {
      const service = createService({
        AI_MAX_INPUT_CHARS: 10,
      });

      await expect(service.generate(messages)).rejects.toMatchObject({
        statusCode: 400,
        code: 'AI_INPUT_LIMIT_EXCEEDED',
      });

      expect(groqMock).not.toHaveBeenCalled();
      expect(cloudflareMock).not.toHaveBeenCalled();
    });
  });

  describe('Usage persistence failures', () => {
    it('should not call AI providers when usage reservation fails', async () => {
      const reserve = vi
        .fn()
        .mockRejectedValue(
          new AppError('AI usage control is temporarily unavailable.', 503, 'AI_USAGE_UNAVAILABLE'),
        );

      const service = createAiService(env, {
        reserve,
      });

      await expect(service.generate(messages)).rejects.toMatchObject({
        statusCode: 503,
        code: 'AI_USAGE_UNAVAILABLE',
      });

      expect(reserve).toHaveBeenCalledOnce();
      expect(groqMock).not.toHaveBeenCalled();
      expect(cloudflareMock).not.toHaveBeenCalled();
    });

    it('should not fallback when usage settlement fails', async () => {
      const settle = vi
        .fn()
        .mockRejectedValueOnce(
          new AppError('AI usage control is temporarily unavailable.', 503, 'AI_USAGE_UNAVAILABLE'),
        );

      const reserve = vi.fn().mockResolvedValue({
        settle,
      });

      groqMock.mockResolvedValueOnce(groqResponse);

      const service = createAiService(env, {
        reserve,
      });

      await expect(service.generate(messages)).rejects.toMatchObject({
        statusCode: 503,
        code: 'AI_USAGE_UNAVAILABLE',
      });

      expect(groqMock).toHaveBeenCalledOnce();
      expect(cloudflareMock).not.toHaveBeenCalled();
      expect(settle).toHaveBeenCalledWith(groqResponse.usage);
    });
  });
});
