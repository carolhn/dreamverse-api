# Local Database Setup

DreamVerse uses PostgreSQL 17, Sequelize 6 and Umzug.

## Requirements

- Node.js 24
- Docker with Docker Compose

## Setup

Create a `.env` file based on `.env.example` and configure
the database credentials.

```bash
docker compose up -d postgres
npm run db:check
npm run db:migrate
```

The default local PostgreSQL port is `5433`.

## Database Commands

| Command                     | Description                  |
| --------------------------- | ---------------------------- |
| `npm run db:check`          | Verify database connection   |
| `npm run db:migrate`        | Apply pending migrations     |
| `npm run db:migrate:status` | Check migration status       |
| `npm run db:migrate:undo`   | Roll back the last migration |
| `docker compose ps`         | Check container status       |
| `docker compose down`       | Stop the database            |

Only roll back migrations when data loss is acceptable.

## Integration Tests

Create a dedicated test database once:

```bash
docker compose exec postgres createdb -U dreamverse dreamverse_test
```

Configure `TEST_DATABASE_URL` in `.env` and run:

```bash
npm run test:integration
```

Integration tests use an isolated database and run automatically in CI.

Never commit database credentials.
