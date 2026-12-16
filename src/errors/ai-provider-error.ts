import type { AiProvider } from '../types/ai.types.js';

export type AiProviderErrorType = 'timeout' | 'network' | 'http' | 'invalid_response';

export class AiProviderError extends Error {
  constructor(
    public readonly provider: AiProvider,
    public readonly type: AiProviderErrorType,
    public readonly statusCode?: number,
  ) {
    super(`AI provider request failed: ${provider} (${type})`);

    this.name = 'AiProviderError';
  }
}
