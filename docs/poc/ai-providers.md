# AI Providers — Proof of Concept

## Objective

Evaluate AI providers for dream interpretation, audio transcription
and image generation.

## Test Results

| Provider   | Model                  |  Latency | Tokens | Status |
| ---------- | ---------------------- | -------: | -----: | ------ |
| Gemini     | gemini-3.1-flash-lite  | 2,952 ms |    497 | Passed |
| Groq       | openai/gpt-oss-20b     |   827 ms |    569 | Passed |
| Cloudflare | @cf/openai/gpt-oss-20b | 2,277 ms |    521 | Passed |
| Groq       | whisper-large-v3-turbo |   990 ms |    N/A | Passed |
| Cloudflare | flux-1-schnell         |      N/A |    N/A | Passed |

## Error Handling Validation

| Provider   | Scenario             | HTTP Status | Result |
| ---------- | -------------------- | ----------: | ------ |
| Groq       | Invalid API key      |         401 | Passed |
| Gemini     | Invalid API key      |         400 | Passed |
| Cloudflare | Invalid API token    |         401 | Passed |
| Groq       | Simulated rate limit |         429 | Passed |
| Cloudflare | Simulated rate limit |         429 | Passed |

## Technical Decisions

- Groq as the primary text generation provider.
- Cloudflare as the fallback text generation provider.
- Groq Whisper for audio transcription.
- Cloudflare FLUX for image generation.
- Prioritize free-tier services.
- Implement provider fallback and usage control.

## Conclusion

The proof of concept validated the selected providers using fictional data.

Gemini was evaluated but was not included in the final integration.

The original proof-of-concept scripts were removed after their
functionality was implemented in the application services.

Results represent individual measurements and do not constitute
a comprehensive performance benchmark.

See the [AI Provider Integration](../ai/providers.md) documentation
for the current implementation.
