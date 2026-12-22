# DreamVerse API

REST API for DreamVerse, an AI-powered platform for dream interpretation,
voice transcription, image generation, and personal dream journaling.

## Features

- User authentication and Google sign-in.
- Password recovery and session management.
- AI-powered dream interpretation.
- Contextual AI conversations.
- Voice transcription.
- AI-powered image generation.
- Personal dream journal (Dream Box).
- Private image storage.
- AI provider fallback and usage control.
- Rate limiting and security.
- Account and associated data deletion.
- Interactive API documentation.

## Tech Stack

- Node.js
- Express
- TypeScript
- PostgreSQL
- Sequelize
- Umzug
- Supabase
- Groq
- Cloudflare Workers AI
- Yup
- Vitest
- OpenAPI and Swagger UI
- Docker
- GitHub Actions

## Prerequisites

- Node.js 24.23.0
- npm 11 or higher
- Docker and Docker Compose

## Getting Started

Clone the repository:

```bash
git clone https://github.com/carolhn/dreamverse-api.git
cd dreamverse-api
```

Install dependencies:

```bash
npm ci
```

Create an `.env` file based on `.env.example` and configure the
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

Interactive API documentation is available through Swagger UI.

- Swagger UI: http://localhost:3333/docs/
- OpenAPI specification: http://localhost:3333/openapi.json

The documentation includes authentication, request and response schemas,
HTTP status codes, audio uploads, and binary image responses.

Protected endpoints require a valid Bearer access token.

## Available Scripts

| Command                     | Description                    |
| --------------------------- | ------------------------------ |
| `npm run dev`               | Start the development server   |
| `npm run build`             | Compile TypeScript             |
| `npm run start`             | Start the compiled application |
| `npm run lint`              | Check code quality             |
| `npm run lint:fix`          | Fix lint issues                |
| `npm run format`            | Format project files           |
| `npm run format:check`      | Check code formatting          |
| `npm run typecheck`         | Check TypeScript types         |
| `npm run test`              | Run unit tests                 |
| `npm run test:watch`        | Run tests in watch mode        |
| `npm run test:coverage`     | Run tests with coverage        |
| `npm run test:integration`  | Run integration tests          |
| `npm run db:check`          | Verify database connection     |
| `npm run db:migrate`        | Apply pending migrations       |
| `npm run db:migrate:status` | Check migration status         |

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

## Additional Documentation

- [Local database setup](docs/database/local-setup.md)
- [Dream image generation](docs/dreams/images.md)
- [Account deletion](docs/auth/account-deletion.md)

## License

This project is licensed under the MIT License.
