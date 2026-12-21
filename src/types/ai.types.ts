export type AiProvider = 'groq' | 'cloudflare';
export type AiMessageRole = 'system' | 'user' | 'assistant';

export interface AiMessage {
  role: AiMessageRole;
  content: string;
}

export interface AiUsage {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
}

export interface AiResponse {
  provider: AiProvider;
  model: string;
  content: string;
  usage: AiUsage | null;
}

export interface AiAudioInput {
  buffer: Buffer;
  mimeType: string;
}

export interface AiImageResponse {
  provider: 'cloudflare';
  model: string;
  buffer: Buffer;
  mimeType: 'image/jpeg' | 'image/png';
}
