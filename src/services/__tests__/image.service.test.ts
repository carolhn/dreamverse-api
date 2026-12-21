import { beforeEach, describe, expect, it, vi } from 'vitest';
import { parseAiEnv } from '../../config/env.js';
import { AiProviderError } from '../../errors/ai-provider-error.js';
import { AppError } from '../../errors/app-error.js';
import { generateImageWithCloudflare } from '../cloudflare.service.js';
import { createImageService } from '../image.service.js';
import type { ImageGenerationInput } from '../../schemas/image.schemas.js';
import type { AiImageResponse } from '../../types/ai.types.js';

vi.mock('../cloudflare.service.js', () => ({
  generateImageWithCloudflare: vi.fn(),
}));

describe('Image Service', () => {
  const env = parseAiEnv({
    GROQ_API_KEY: 'test-groq-key',
    CLOUDFLARE_ACCOUNT_ID: 'test-account-id',
    CLOUDFLARE_API_TOKEN: 'test-cloudflare-token',
  });

  const input: ImageGenerationInput = {
    content: 'I dreamed that I was falling from a mountain.',
    history: [],
  };

  const imageResponse: AiImageResponse = {
    provider: 'cloudflare',
    model: env.CLOUDFLARE_IMAGE_MODEL,
    buffer: Buffer.from('generated-image'),
    mimeType: 'image/jpeg',
  };

  const cloudflareMock = vi.mocked(generateImageWithCloudflare);

  const usageService = {
    reserveImage: vi.fn<() => Promise<boolean>>(),
  };

  beforeEach(() => {
    vi.resetAllMocks();

    usageService.reserveImage.mockResolvedValue(true);

    cloudflareMock.mockResolvedValue(imageResponse);
  });

  function createService() {
    return createImageService(env, usageService);
  }

  describe('Image generation', () => {
    it('should generate a dream image using Cloudflare', async () => {
      const service = createService();

      await expect(service.generate(input)).resolves.toEqual(imageResponse);

      expect(cloudflareMock).toHaveBeenCalledOnce();

      expect(cloudflareMock).toHaveBeenCalledWith(expect.any(String), env);
    });

    it('should include the dream content in the prompt', async () => {
      const service = createService();

      await service.generate(input);

      expect(cloudflareMock).toHaveBeenCalledWith(expect.stringContaining(input.content), env);
    });

    it('should request a surreal and ethereal illustration', async () => {
      const service = createService();

      await service.generate(input);

      expect(cloudflareMock).toHaveBeenCalledWith(
        expect.stringContaining('surreal and ethereal illustration'),
        env,
      );
    });

    it('should request an image without text or watermarks', async () => {
      const service = createService();

      await service.generate(input);

      expect(cloudflareMock).toHaveBeenCalledWith(
        expect.stringContaining('No text, letters or watermarks.'),
        env,
      );
    });

    it('should support PNG image responses', async () => {
      const response: AiImageResponse = {
        ...imageResponse,
        mimeType: 'image/png',
      };

      cloudflareMock.mockResolvedValueOnce(response);

      const service = createService();

      await expect(service.generate(input)).resolves.toEqual(response);
    });
  });

  describe('Dream context', () => {
    it('should generate an image without conversation history', async () => {
      const service = createService();

      await service.generate(input);

      expect(cloudflareMock).toHaveBeenCalledWith(
        expect.stringContaining('No additional details.'),
        env,
      );
    });

    it('should include additional details provided by the user', async () => {
      const service = createService();

      await service.generate({
        ...input,
        history: [
          {
            role: 'user',
            content: 'My mother caught me before I fell.',
          },
        ],
      });

      expect(cloudflareMock).toHaveBeenCalledWith(
        expect.stringContaining('My mother caught me before I fell.'),
        env,
      );
    });

    it('should exclude assistant messages from the image prompt', async () => {
      const service = createService();

      await service.generate({
        ...input,
        history: [
          {
            role: 'assistant',
            content: 'This could represent emotional support.',
          },
          {
            role: 'user',
            content: 'My mother was wearing a blue dress.',
          },
        ],
      });

      const prompt = cloudflareMock.mock.calls[0]?.[0];

      expect(prompt).toContain('My mother was wearing a blue dress.');

      expect(prompt).not.toContain('This could represent emotional support.');
    });

    it('should use default context when history contains only assistant messages', async () => {
      const service = createService();

      await service.generate({
        ...input,
        history: [
          {
            role: 'assistant',
            content: 'This dream may represent security.',
          },
        ],
      });

      expect(cloudflareMock).toHaveBeenCalledWith(
        expect.stringContaining('No additional details.'),
        env,
      );
    });

    it('should combine multiple user messages', async () => {
      const service = createService();

      await service.generate({
        ...input,
        history: [
          {
            role: 'user',
            content: 'The sky was purple.',
          },
          {
            role: 'assistant',
            content: 'What else do you remember?',
          },
          {
            role: 'user',
            content: 'There were stars everywhere.',
          },
        ],
      });

      const prompt = cloudflareMock.mock.calls[0]?.[0];

      expect(prompt).toContain('The sky was purple.');
      expect(prompt).toContain('There were stars everywhere.');
      expect(prompt).not.toContain('What else do you remember?');
    });

    it('should limit dream content to 1200 characters', async () => {
      const service = createService();

      const content = 'a'.repeat(1200) + 'excluded-dream-content';

      await service.generate({
        ...input,
        content,
      });

      const prompt = cloudflareMock.mock.calls[0]?.[0];

      expect(prompt).toContain('a'.repeat(1200));
      expect(prompt).not.toContain('excluded-dream-content');
    });

    it('should preserve only the last 500 characters of conversation context', async () => {
      const service = createService();

      await service.generate({
        ...input,
        history: [
          {
            role: 'user',
            content: 'excluded-old-context',
          },
          {
            role: 'user',
            content: 'b'.repeat(500),
          },
        ],
      });

      const prompt = cloudflareMock.mock.calls[0]?.[0];

      expect(prompt).toContain('b'.repeat(500));
      expect(prompt).not.toContain('excluded-old-context');
    });
  });

  describe('Usage limits', () => {
    it('should reserve image usage before calling Cloudflare', async () => {
      const service = createService();

      await service.generate(input);

      expect(usageService.reserveImage).toHaveBeenCalledOnce();

      expect(usageService.reserveImage).toHaveBeenCalledBefore(cloudflareMock);
    });

    it('should reject requests when the image quota is exhausted', async () => {
      usageService.reserveImage.mockResolvedValue(false);

      const service = createService();

      await expect(service.generate(input)).rejects.toMatchObject({
        statusCode: 429,
        code: 'IMAGE_USAGE_LIMIT_EXCEEDED',
      });

      expect(cloudflareMock).not.toHaveBeenCalled();
    });

    it('should reserve usage for every image generation request', async () => {
      const service = createService();

      await service.generate(input);
      await service.generate(input);

      expect(usageService.reserveImage).toHaveBeenCalledTimes(2);

      expect(cloudflareMock).toHaveBeenCalledTimes(2);
    });

    it('should return 429 when Cloudflare reaches its rate limit', async () => {
      cloudflareMock.mockRejectedValueOnce(new AiProviderError('cloudflare', 'http', 429));

      const service = createService();

      await expect(service.generate(input)).rejects.toMatchObject({
        statusCode: 429,
        code: 'IMAGE_USAGE_LIMIT_EXCEEDED',
      });
    });

    it('should not call Cloudflare again when the quota is exhausted', async () => {
      usageService.reserveImage.mockResolvedValueOnce(true).mockResolvedValueOnce(false);

      const service = createService();

      await expect(service.generate(input)).resolves.toEqual(imageResponse);

      await expect(service.generate(input)).rejects.toMatchObject({
        statusCode: 429,
        code: 'IMAGE_USAGE_LIMIT_EXCEEDED',
      });

      expect(usageService.reserveImage).toHaveBeenCalledTimes(2);
      expect(cloudflareMock).toHaveBeenCalledOnce();
    });
  });

  describe('Provider errors', () => {
    it('should return 502 when the provider response is invalid', async () => {
      cloudflareMock.mockRejectedValueOnce(new AiProviderError('cloudflare', 'invalid_response'));

      const service = createService();

      await expect(service.generate(input)).rejects.toMatchObject({
        statusCode: 502,
        code: 'INVALID_IMAGE_RESPONSE',
      });
    });

    it.each(['timeout', 'network'] as const)(
      'should return 503 on provider %s errors',
      async (type) => {
        cloudflareMock.mockRejectedValueOnce(new AiProviderError('cloudflare', type));

        const service = createService();

        await expect(service.generate(input)).rejects.toMatchObject({
          statusCode: 503,
          code: 'IMAGE_SERVICE_UNAVAILABLE',
        });
      },
    );

    it.each([400, 401, 403, 500, 502, 503, 504])(
      'should return 503 when Cloudflare returns HTTP %s',
      async (status) => {
        cloudflareMock.mockRejectedValueOnce(new AiProviderError('cloudflare', 'http', status));

        const service = createService();

        await expect(service.generate(input)).rejects.toMatchObject({
          statusCode: 503,
          code: 'IMAGE_SERVICE_UNAVAILABLE',
        });
      },
    );

    it('should propagate unexpected errors', async () => {
      const error = new Error('Unexpected image generation error');

      cloudflareMock.mockRejectedValueOnce(error);

      const service = createService();

      await expect(service.generate(input)).rejects.toBe(error);
    });

    it('should not retry image generation automatically', async () => {
      cloudflareMock.mockRejectedValueOnce(new AiProviderError('cloudflare', 'network'));

      const service = createService();

      await expect(service.generate(input)).rejects.toMatchObject({
        statusCode: 503,
        code: 'IMAGE_SERVICE_UNAVAILABLE',
      });

      expect(cloudflareMock).toHaveBeenCalledOnce();
      expect(usageService.reserveImage).toHaveBeenCalledOnce();
    });
  });

  describe('Usage persistence failures', () => {
    it('should not call Cloudflare when image usage reservation fails', async () => {
      usageService.reserveImage.mockRejectedValueOnce(
        new AppError('AI usage control is temporarily unavailable.', 503, 'AI_USAGE_UNAVAILABLE'),
      );

      const service = createService();

      await expect(service.generate(input)).rejects.toMatchObject({
        statusCode: 503,
        code: 'AI_USAGE_UNAVAILABLE',
      });

      expect(usageService.reserveImage).toHaveBeenCalledOnce();
      expect(cloudflareMock).not.toHaveBeenCalled();
    });
  });
});
