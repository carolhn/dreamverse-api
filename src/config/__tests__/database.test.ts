import { describe, expect, it } from 'vitest';

import { createDatabase } from '../database.js';

describe('createDatabase', () => {
  it('should configure a PostgreSQL database connection', async () => {
    const database = createDatabase({
      DATABASE_URL: 'postgresql://test:test@localhost:5433/dreamverse_test',
    });

    try {
      expect(database.getDialect()).toBe('postgres');
    } finally {
      await database.close();
    }
  });

  it('should reject an invalid database configuration', () => {
    expect(() => createDatabase({})).toThrow(
      'DATABASE_URL must be a valid PostgreSQL connection URL',
    );
  });
});
