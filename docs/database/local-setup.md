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
