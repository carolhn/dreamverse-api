import type { AiEnv } from '../config/env.js';
import { AiProviderError } from '../errors/ai-provider-error.js';
import { AppError } from '../errors/app-error.js';
import type { AiAudioInput, AiMessage, AiResponse } from '../types/ai.types.js';
import { requestChatCompletion } from './ai-provider.service.js';

const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';

const GROQ_TRANSCRIPTION_URL = 'https://api.groq.com/openai/v1/audio/transcriptions';

const AUDIO_EXTENSIONS = new Map([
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
]);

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

export async function transcribeWithGroq(audio: AiAudioInput, env: AiEnv): Promise<string> {
  const extension = AUDIO_EXTENSIONS.get(audio.mimeType);

  if (!extension) {
    throw new AppError('Unsupported audio format.', 415, 'UNSUPPORTED_AUDIO_FORMAT');
  }

  const formData = new FormData();

  const audioBlob = new Blob([Uint8Array.from(audio.buffer)], { type: audio.mimeType });

  formData.append('file', audioBlob, `recording.${extension}`);

  formData.append('model', env.GROQ_TRANSCRIPTION_MODEL);
  formData.append('response_format', 'json');
  formData.append('temperature', '0');

  const signal = AbortSignal.timeout(env.GROQ_TRANSCRIPTION_TIMEOUT_MS);

  try {
    const response = await fetch(GROQ_TRANSCRIPTION_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.GROQ_API_KEY}`,
      },
      body: formData,
      signal,
    });

    if (!response.ok) {
      throw new AiProviderError('groq', 'http', response.status);
    }

    let data: { text?: unknown } | null;

    try {
      data = (await response.json()) as {
        text?: unknown;
      } | null;
    } catch {
      throw new AiProviderError('groq', signal.aborted ? 'timeout' : 'invalid_response');
    }

    if (typeof data?.text !== 'string' || !data.text.trim()) {
      throw new AiProviderError('groq', 'invalid_response');
    }

    return data.text.trim();
  } catch (error) {
    if (error instanceof AiProviderError) {
      throw error;
    }

    throw new AiProviderError('groq', signal.aborted ? 'timeout' : 'network');
  }
}
