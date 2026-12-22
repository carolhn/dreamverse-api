# AI Provider Integration

## Providers

| Provider              | Model                                | Responsibility           |
| --------------------- | ------------------------------------ | ------------------------ |
| Groq                  | openai/gpt-oss-20b                   | Primary text generation  |
| Cloudflare Workers AI | @cf/openai/gpt-oss-20b               | Fallback text generation |
| Groq                  | whisper-large-v3-turbo               | Audio transcription      |
| Cloudflare Workers AI | @cf/black-forest-labs/flux-1-schnell | Image generation         |

## Fallback

Groq is the primary provider for dream interpretation and conversation.

Cloudflare is used when Groq reaches its configured usage limits,
times out, returns a network error, an invalid provider response,
HTTP 408, HTTP 429, or HTTP 5xx.

Authentication and invalid request errors do not trigger fallback.

## Usage Limits

The application uses 90% of its configured provider quotas by default.

| Resource                           | Default Internal Limit |
| ---------------------------------- | ---------------------: |
| Groq text requests/minute          |                      9 |
| Groq text requests/day             |                     90 |
| Groq tokens/minute                 |                  7,200 |
| Groq tokens/day                    |                180,000 |
| Groq transcription requests/minute |                      9 |
| Groq transcription requests/day    |                     90 |
| Groq audio seconds/hour            |                  1,620 |
| Groq audio seconds/day             |                  6,480 |
| Cloudflare neurons/day             |                  9,000 |

The percentage is configurable through `AI_USAGE_LIMIT_PERCENTAGE`.

## Usage Persistence

AI usage reservations are persisted in PostgreSQL in the `ai_usage` table.

- Usage survives application restarts.
- PostgreSQL advisory locks protect concurrent reservations.
- Resources are reserved before provider requests.
- Text reservations are reconciled when token usage is available.
- Missing usage information or failed requests retain the estimated reservation.
- Audio reservations use the recording duration, with a minimum of 10 seconds.
- Cloudflare text and image generation share the same daily neuron budget.
- Daily usage windows follow UTC.

Provider requests are blocked when usage reservation is unavailable.

## Configuration

See [`.env.example`](../../.env.example) for provider credentials,
models, timeouts and usage limits.

## Privacy

- Keep provider credentials server-side.
- Never log personal dream content.
- Use fictional data during development.

## Limitations

- Estimated usage may differ from actual provider consumption.
- Configured quotas must be reviewed against provider limits.
- Provider accounts must remain on free plans.
- Production privacy requirements remain under review.

## References

- https://console.groq.com/docs/rate-limits
- https://developers.cloudflare.com/workers-ai/platform/pricing/
