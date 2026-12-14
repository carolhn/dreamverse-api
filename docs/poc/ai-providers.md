# AI Providers — Proof of Concept

## Objective

Evaluate AI providers for dream interpretation,
audio transcription and image generation.

## Test Results

| Provider   | Model                  | Latency | Tokens | Status |
| ---------- | ---------------------- | ------- | ------ | ------ |
| Gemini     | gemini-3.1-flash-lite  | 2952 ms | 497    | Passed |
| Groq       | openai/gpt-oss-20b     | 827 ms  | 569    | Passed |
| Groq       | whisper-large-v3-turbo | 990 ms  | N/A    | Passed |
| Cloudflare | flux-1-schnell         | N/A     | N/A    | Passed |

## Technical Decisions

- Use Groq for dream interpretation and conversation.
- Use Groq Whisper for audio transcription.
- Use Cloudflare Workers AI for image generation.
- Keep Gemini as a development-only alternative
  using fictional data.

## Privacy and Security

- Enable Zero Data Retention where available.
- Never expose API credentials to the frontend.
- Never commit API keys or audio recordings.
- Avoid logging personal dream reports.
- Use fictional data during development.

## Limitations

- Results are based on a limited number of tests.
- Free-tier quotas may change.
- AI responses may contain inaccurate interpretations.
- Dream interpretations must not provide diagnoses
  or predictions.
- Structured responses and provider abstraction
  will be implemented in future tasks.
- Production privacy requirements remain under review.

## Test Results

| Provider   | Model                  | Latency | Tokens | Status |
| ---------- | ---------------------- | ------- | ------ | ------ |
| Gemini     | gemini-3.1-flash-lite  | 2952 ms | 497    | Passed |
| Groq       | openai/gpt-oss-20b     | 827 ms  | 569    | Passed |
| Cloudflare | @cf/openai/gpt-oss-20b | 2277 ms | 521    | Passed |
| Groq       | whisper-large-v3-turbo | 990 ms  | N/A    | Passed |
| Cloudflare | flux-1-schnell         | N/A     | N/A    | Passed |

## Technical Decisions

- Use Groq as the primary interpretation provider.
- Use Cloudflare as the fallback interpretation provider.
- Use Groq Whisper for audio transcription.
- Use Cloudflare FLUX for image generation.
- Keep Gemini for development experiments with fictional data.
- Prioritize free-tier services.
- Implement provider abstraction and automatic fallback.
- Implement usage limits and quota management.
- Prevent unexpected costs.
- Enable Zero Data Retention where available.

## Authentication Validation

| Provider   | Scenario          | HTTP Status | Result |
| ---------- | ----------------- | ----------- | ------ |
| Groq       | Invalid API key   | 401         | Passed |
| Gemini     | Invalid API key   | 400         | Passed |
| Cloudflare | Invalid API token | 401         | Passed |

## Quota Validation

- Groq: simulated HTTP 429 successfully handled.
- Cloudflare: simulated HTTP 429 successfully handled.
- No real provider quotas were exhausted during testing.
- Automatic fallback will be implemented in a future task.

## References

- https://console.groq.com/docs/rate-limits
- https://console.groq.com/docs/your-data
- https://developers.cloudflare.com/workers-ai/
- https://ai.google.dev/gemini-api/terms
