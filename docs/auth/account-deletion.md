# Account Deletion

DreamVerse allows authenticated users to permanently delete their accounts
and associated application data.

## Endpoint

`DELETE /auth/me`

Requires a valid Bearer access token.

### Responses

| Status | Description                               |
| ------ | ----------------------------------------- |
| 204    | Account successfully deleted              |
| 401    | Invalid or missing authentication         |
| 403    | Account unavailable or email not verified |
| 429    | Rate limit exceeded                       |
| 503    | Account deletion could not be completed   |

## Deletion Flow

1. Register the account deletion request.
2. Block regular access and new account-related writes.
3. Discard temporary image drafts.
4. Remove registered and orphan images from Supabase Storage.
5. Delete the user and associated PostgreSQL records.
6. Permanently delete the Supabase Auth identity.
7. Mark the deletion request as completed.

## Data Removal

- User profile
- Saved dreams
- Conversations
- Messages
- Generated images
- Temporary image drafts
- Supabase authentication identity

## Concurrency Protection

PostgreSQL advisory locks prevent concurrent account-related writes
during deletion.

The `account_deletions` table retains the user UUID and request
timestamps to track deletion progress and prevent profile recreation.

## Failure Recovery

Incomplete deletion requests remain pending and can be retried.

To recover pending requests, stop the API, verify the target environment,
and run:

```bash
npm run db:retry-account-deletions -- --confirm
```

The recovery process does not expose credentials or personal content.
