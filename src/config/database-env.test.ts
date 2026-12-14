import { describe, expect, it } from 'vitest';

import { parseDatabaseEnv } from './database-env.js';

describe('parseDatabaseEnv', () => {
  it.each(['postgresql', 'postgres'])('should accept a valid %s connection URL', (protocol) => {
    const databaseUrl = `${protocol}://test:test@localhost:5433/dreamverse_test`;

    const result = parseDatabaseEnv({
      DATABASE_URL: databaseUrl,
    });

    expect(result).toEqual({
      DATABASE_URL: databaseUrl,
    });
  });

  it('should reject a missing DATABASE_URL', () => {
    expect(() => parseDatabaseEnv({})).toThrow(
      'DATABASE_URL must be a valid PostgreSQL connection URL',
    );
  });

  it.each([
    '',
    'invalid-url',
    'mysql://test:test@localhost:3306/database',
    'postgresql://localhost:5433/database',
    'postgresql://test@localhost:5433/database',
    'postgresql://test:test@localhost:5433',
  ])('should reject an invalid database URL: %s', (databaseUrl) => {
    expect(() =>
      parseDatabaseEnv({
        DATABASE_URL: databaseUrl,
      }),
    ).toThrow('DATABASE_URL must be a valid PostgreSQL connection URL');
  });

  it('should not expose credentials in validation errors', () => {
    expect(() =>
      parseDatabaseEnv({
        DATABASE_URL: 'mysql://test:secret@localhost:5433/database',
      }),
    ).toThrow(/^DATABASE_URL must be a valid PostgreSQL connection URL$/);
  });
});
