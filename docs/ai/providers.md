# AI Provider Integration

## Providers

| Provider              | Model                  | Responsibility |
| --------------------- | ---------------------- | -------------- |
| Groq                  | openai/gpt-oss-20b     | Primary        |
| Cloudflare Workers AI | @cf/openai/gpt-oss-20b | Fallback       |

## Fallback

Cloudflare is used when Groq reaches its usage limit, returns a rate limit error, times out, becomes unavailable or returns an invalid response.

Authentication and invalid request errors do not trigger fallback.

## Usage Limits

The application uses 90% of the configured provider quotas by default.

| Resource               | Internal Limit |
| ---------------------- | -------------: |
| Groq requests/minute   |              9 |
| Groq requests/day      |             90 |
| Groq tokens/minute     |          7,200 |
| Groq tokens/day        |        180,000 |
| Cloudflare neurons/day |          9,000 |

The usage percentage is configurable through `AI_USAGE_LIMIT_PERCENTAGE`.

Resources are reserved before each request and reconciled with the reported token usage.

## Configuration

See `.env.example` for provider credentials, models, timeouts and usage limits.

## Privacy

- Never expose provider credentials.
- Never log personal dream content.
- Use fictional data during development.

## Limitations

- Usage counters are stored in memory and reset on application restart.
- Usage estimation does not guarantee exact provider consumption.
- Multiple application instances require shared usage storage.
- Cloudflare image generation must share its daily neuron budget.
- Provider accounts must remain on free plans.
- Production privacy requirements remain under review.

## References

- https://console.groq.com/docs/rate-limits
- https://developers.cloudflare.com/workers-ai/platform/pricing/
