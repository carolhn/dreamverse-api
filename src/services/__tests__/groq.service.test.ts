import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseAiEnv } from '../../config/env.js';
import { AiProviderError } from '../../errors/ai-provider-error.js';
import type { AiAudioInput } from '../../types/ai.types.js';
import { transcribeWithGroq } from '../groq.service.js';

describe('Groq Whisper', () => {
  const env = parseAiEnv({
    GROQ_API_KEY: 'test-groq-key',
    CLOUDFLARE_ACCOUNT_ID: 'test-account-id',
    CLOUDFLARE_API_TOKEN: 'test-cloudflare-token',
  });

  const audio: AiAudioInput = {
    buffer: Buffer.from('fictional-audio-content'),
    mimeType: 'audio/ogg',
  };

  const transcription = 'Sonhei que estava caindo e alguém me segurou.';

  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    fetchMock.mockReset();

    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  describe('Successful transcription', () => {
    it('should return transcribed audio text', async () => {
      fetchMock.mockResolvedValueOnce(
        Response.json({
          text: transcription,
        }),
      );

      await expect(transcribeWithGroq(audio, env)).resolves.toBe(transcription);

      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('should trim whitespace from the transcription', async () => {
      fetchMock.mockResolvedValueOnce(
        Response.json({
          text: `   ${transcription}   `,
        }),
      );

      await expect(transcribeWithGroq(audio, env)).resolves.toBe(transcription);
    });

    it('should send audio using multipart form data', async () => {
      fetchMock.mockResolvedValueOnce(
        Response.json({
          text: transcription,
        }),
      );

      await transcribeWithGroq(audio, env);

      expect(fetchMock).toHaveBeenCalledWith(
        'https://api.groq.com/openai/v1/audio/transcriptions',
        expect.objectContaining({
          method: 'POST',
          headers: {
            Authorization: 'Bearer test-groq-key',
          },
          body: expect.any(FormData),
          signal: expect.any(AbortSignal),
        }),
      );

      const body = fetchMock.mock.calls[0]?.[1]?.body;

      expect(body).toBeInstanceOf(FormData);

      if (!(body instanceof FormData)) {
        throw new Error('Expected multipart form data.');
      }

      expect(body.get('model')).toBe(env.GROQ_TRANSCRIPTION_MODEL);
      expect(body.get('response_format')).toBe('json');
      expect(body.get('temperature')).toBe('0');
      expect(body.has('language')).toBe(false);

      const file = body.get('file');

      expect(file).toBeInstanceOf(File);

      if (!(file instanceof File)) {
        throw new Error('Expected an audio file.');
      }

      expect(file.name).toBe('recording.ogg');
      expect(file.type).toBe(audio.mimeType);
      expect(file.size).toBe(audio.buffer.length);

      const content = Buffer.from(await file.arrayBuffer());

      expect(content).toEqual(audio.buffer);
    });
  });

  describe('Audio formats', () => {
    it.each([
      ['audio/webm', 'webm'],
      ['audio/ogg', 'ogg'],
      ['application/ogg', 'ogg'],
      ['audio/wav', 'wav'],
      ['audio/x-wav', 'wav'],
      ['audio/mpeg', 'mp3'],
      ['audio/mp3', 'mp3'],
      ['audio/mp4', 'm4a'],
      ['audio/x-m4a', 'm4a'],
      ['audio/flac', 'flac'],
      ['audio/x-flac', 'flac'],
    ])('should generate the correct filename for %s', async (mimeType, extension) => {
      fetchMock.mockResolvedValueOnce(
        Response.json({
          text: transcription,
        }),
      );

      await transcribeWithGroq(
        {
          ...audio,
          mimeType,
        },
        env,
      );

      const body = fetchMock.mock.calls[0]?.[1]?.body;

      if (!(body instanceof FormData)) {
        throw new Error('Expected multipart form data.');
      }

      const file = body.get('file');

      if (!(file instanceof File)) {
        throw new Error('Expected an audio file.');
      }

      expect(file.name).toBe(`recording.${extension}`);
    });

    it('should reject unsupported audio formats', async () => {
      await expect(
        transcribeWithGroq(
          {
            ...audio,
            mimeType: 'application/pdf',
          },
          env,
        ),
      ).rejects.toMatchObject({
        statusCode: 415,
        code: 'UNSUPPORTED_AUDIO_FORMAT',
      });

      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  describe('Provider failures', () => {
    it.each([400, 401, 403, 429, 500, 503])('should handle HTTP status %s', async (status) => {
      fetchMock.mockResolvedValueOnce(new Response(null, { status }));

      await expect(transcribeWithGroq(audio, env)).rejects.toMatchObject({
        name: 'AiProviderError',
        provider: 'groq',
        type: 'http',
        statusCode: status,
      });
    });

    it('should handle network failures', async () => {
      fetchMock.mockRejectedValueOnce(new Error('Network failure'));

      await expect(transcribeWithGroq(audio, env)).rejects.toMatchObject({
        provider: 'groq',
        type: 'network',
      });
    });

    it('should handle request timeouts', async () => {
      vi.spyOn(AbortSignal, 'timeout').mockReturnValue(AbortSignal.abort());

      fetchMock.mockRejectedValueOnce(new Error('Request aborted'));

      await expect(transcribeWithGroq(audio, env)).rejects.toMatchObject({
        provider: 'groq',
        type: 'timeout',
      });
    });
  });

  describe('Invalid provider responses', () => {
    it('should reject invalid JSON responses', async () => {
      fetchMock.mockResolvedValueOnce(new Response('invalid-json', { status: 200 }));

      await expect(transcribeWithGroq(audio, env)).rejects.toMatchObject({
        type: 'invalid_response',
      });
    });

    it.each(['', '   ', null, 123])(
      'should reject invalid transcription content: %s',
      async (text) => {
        fetchMock.mockResolvedValueOnce(Response.json({ text }));

        await expect(transcribeWithGroq(audio, env)).rejects.toBeInstanceOf(AiProviderError);
      },
    );

    it('should reject missing transcription content', async () => {
      fetchMock.mockResolvedValueOnce(Response.json({}));

      await expect(transcribeWithGroq(audio, env)).rejects.toMatchObject({
        type: 'invalid_response',
      });
    });

    it('should reject a null response', async () => {
      fetchMock.mockResolvedValueOnce(Response.json(null));

      await expect(transcribeWithGroq(audio, env)).rejects.toMatchObject({
        type: 'invalid_response',
      });
    });
  });
});
