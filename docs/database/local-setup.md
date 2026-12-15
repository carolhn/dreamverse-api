# Local Database Setup

## Overview

DreamVerse uses PostgreSQL 17 and Sequelize 6
for database persistence.

## Requirements

- Node.js 24
- Docker Desktop
- Docker Compose

## Start the Database

```bash
docker compose up -d postgres
```

## Verify Database Status

```bash
docker compose ps
```

## Environment Variables

Configure the following variables in the `.env` file:

- POSTGRES_DB
- POSTGRES_USER
- POSTGRES_PASSWORD
- POSTGRES_PORT
- DATABASE_URL

The default local PostgreSQL port is 5433.

Never commit real database credentials.

## Verify Database Connection

```bash
npm run db:check
```

## Stop the Database

```bash
docker compose down
```

Database data is persisted using a Docker volume.

## Technical Decisions

- PostgreSQL runs locally using Docker Compose.
- Sequelize 6 manages database access.
- Database migrations will be introduced in DV-008.
- Yup validates database environment variables.
- Database credentials are not exposed in application logs.
- Business models and migrations will be introduced in DV-008.

## Database Migrations

DreamVerse uses Umzug to manage versioned database migrations.

```bash
npm run db:migrate
npm run db:migrate:status
npm run db:migrate:undo
```

Rollback commands should only be used in development
when data loss is acceptable.

## Integration Tests

Create a dedicated PostgreSQL test database:

```bash
docker compose exec postgres createdb -U dreamverse dreamverse_test
```

Configure `TEST_DATABASE_URL` in the local `.env` file.

Run the integration tests:

```bash
npm run test:integration
```

Integration tests apply pending migrations and validate
database persistence, constraints and relationships.

Each test rolls back its transaction to prevent test data
from remaining in the database.

GitHub Actions provisions a temporary PostgreSQL instance
to run integration tests during CI.
