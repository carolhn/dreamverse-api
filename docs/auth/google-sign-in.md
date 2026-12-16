# Google Sign-In

DreamVerse uses Google OAuth 2.0 through Supabase Auth with the PKCE authentication flow.

## Configuration

### Google Cloud

- Create an OAuth client of type Web application.
- Configure the consent screen and test users.
- Add the authorized redirect URI:

```text
https://<project-ref>.supabase.co/auth/v1/callback
```

### Supabase

- Enable the Google authentication provider.
- Configure the OAuth Client ID and Client Secret.
- Configure the DEV redirect URLs:

```text
http://localhost:3000/auth/callback
http://127.0.0.1:3000/auth/callback
```

Google credentials must not be committed to the repository.

## Authentication Flow

1. The frontend initiates Google OAuth using Supabase Auth.
2. Google authenticates the user.
3. Supabase redirects the user with an authorization code.
4. The client exchanges the code for a Supabase session.
5. The client calls `GET /auth/me` with the access token.
6. The API validates the session and synchronizes the user profile.

## User Synchronization

- Users are identified by their Supabase UUID.
- Existing profiles are preserved.
- Google profile metadata is used to populate names and avatars.
- Verified email addresses are required.
- Repeated sign-ins reuse the existing user profile.

## Local Validation

Start the database and API:

```bash
docker compose up -d postgres
npm run dev
```

Run the Google authentication POC in another terminal:

```bash
npx tsx scripts/poc/google-auth.ts
```

Open the generated URL and complete the authentication flow.

## Automated Tests

```bash
npm run test:coverage
npm run test:integration
```
