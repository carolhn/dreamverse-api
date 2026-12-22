# DreamVerse API

REST API for DreamVerse, an AI-powered platform for dream interpretation,
contextual conversations, voice transcription, image generation and
personal dream journaling.

## Features

- Email authentication and Google OAuth.
- Password recovery and session management.
- AI-powered dream interpretation and conversations.
- Audio transcription.
- Dream image generation and private storage.
- Personal dream journal (Dream Box).
- AI provider fallback and persistent usage control.
- Account and associated data deletion.
- Request validation, rate limiting and security.
- Interactive API documentation.

## Tech Stack

| Category                   | Technologies                 |
| -------------------------- | ---------------------------- |
| Backend                    | Node.js, Express, TypeScript |
| Database                   | PostgreSQL, Sequelize, Umzug |
| Authentication and Storage | Supabase                     |
| Artificial Intelligence    | Groq, Cloudflare Workers AI  |
| Validation                 | Yup                          |
| Testing                    | Vitest, Supertest            |
| Documentation              | OpenAPI, Swagger UI          |
| Infrastructure             | Docker, GitHub Actions       |
| Code Quality               | ESLint, Prettier             |

## Getting Started

### Prerequisites

- Node.js 24.23.0
- npm 11 or higher
- Docker and Docker Compose

### Installation

Clone the repository and install dependencies:

```bash
git clone https://github.com/carolhn/dreamverse-api.git
cd dreamverse-api
npm ci
```

Create a `.env` file based on `.env.example` and configure the
required credentials.

Start PostgreSQL and apply database migrations:

```bash
docker compose up -d --wait postgres
npm run db:migrate
```

Start the development server:

```bash
npm run dev
```

The API will be available at http://localhost:3333.

## API Documentation

- Swagger UI: http://localhost:3333/docs/
- OpenAPI specification: http://localhost:3333/openapi.json

Protected endpoints require a valid Bearer access token.

## Project Structure

```text
src/
├── config/
├── controllers/
├── errors/
├── middlewares/
├── migrations/
├── models/
├── openapi/
├── routes/
├── schemas/
├── services/
├── types/
├── app.ts
└── server.ts
```

## Available Scripts

| Command                              | Description                     |
| ------------------------------------ | ------------------------------- |
| `npm run dev`                        | Start the development server    |
| `npm run build`                      | Compile TypeScript              |
| `npm run start`                      | Start the compiled application  |
| `npm run lint`                       | Check code quality              |
| `npm run lint:fix`                   | Fix lint issues                 |
| `npm run format`                     | Format project files            |
| `npm run format:check`               | Check code formatting           |
| `npm run typecheck`                  | Check TypeScript types          |
| `npm run test`                       | Run unit tests                  |
| `npm run test:watch`                 | Run tests in watch mode         |
| `npm run test:coverage`              | Run tests with coverage         |
| `npm run test:integration`           | Run integration tests           |
| `npm run db:check`                   | Verify database connection      |
| `npm run db:migrate`                 | Apply pending migrations        |
| `npm run db:migrate:status`          | Check migration status          |
| `npm run db:migrate:undo`            | Roll back the last migration    |
| `npm run db:retry-account-deletions` | Retry pending account deletions |

## Quality Assurance

Continuous integration validates formatting, linting, TypeScript types,
unit tests, integration tests and application builds.

The minimum global test coverage threshold is 80%.

Integration tests require a dedicated PostgreSQL test database.
See the local database setup guide for configuration instructions.

## Documentation

- [Local database setup](docs/database/local-setup.md)
- [AI provider integration](docs/ai/providers.md)
- [AI proof of concept](docs/poc/ai-providers.md)
- [Dream image generation](docs/dreams/images.md)
- [Account deletion](docs/auth/account-deletion.md)

## License

This project is licensed under the [MIT License](LICENSE).
