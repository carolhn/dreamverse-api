import { describe, expect, it } from 'vitest';
import { parseDatabaseEnv, parseEnv, parseSupabaseEnv } from '../env.js';

describe('parseEnv', () => {
  it('should parse valid environment variables', () => {
    const result = parseEnv({
      NODE_ENV: 'development',
      APP_ENV: 'dev',
      PORT: '3333',
    });

    expect(result).toEqual({
      NODE_ENV: 'development',
      APP_ENV: 'dev',
      PORT: 3333,
    });
  });

  it('should use default values when optional variables are missing', () => {
    const result = parseEnv({
      APP_ENV: 'dev',
    });

    expect(result).toEqual({
      NODE_ENV: 'development',
      APP_ENV: 'dev',
      PORT: 3333,
    });
  });

  it.each(['dev', 'qa', 'prod'])('should accept %s as application environment', (environment) => {
    const result = parseEnv({
      APP_ENV: environment,
    });

    expect(result.APP_ENV).toBe(environment);
  });

  it('should reject an invalid NODE_ENV', () => {
    expect(() =>
      parseEnv({
        NODE_ENV: 'invalid',
        APP_ENV: 'dev',
      }),
    ).toThrow();
  });

  it('should reject an invalid APP_ENV', () => {
    expect(() =>
      parseEnv({
        APP_ENV: 'invalid',
      }),
    ).toThrow();
  });

  it('should reject a missing APP_ENV', () => {
    expect(() => parseEnv({})).toThrow();
  });

  it.each(['invalid', '0', '-1', '65536', '3.5'])('should reject invalid port %s', (port) => {
    expect(() =>
      parseEnv({
        APP_ENV: 'dev',
        PORT: port,
      }),
    ).toThrow();
  });
});

describe('parseDatabaseEnv', () => {
  it.each(['postgresql', 'postgres'])('should accept a valid %s connection URL', (protocol) => {
    const databaseUrl = `${protocol}://test:test@localhost:5433/dreamverse_test`;

    expect(
      parseDatabaseEnv({
        DATABASE_URL: databaseUrl,
      }),
    ).toEqual({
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

describe('parseSupabaseEnv', () => {
  const validEnvironment = {
    SUPABASE_URL: 'https://example.supabase.co',
    SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test_key',
  };

  it('should parse valid Supabase environment variables', () => {
    expect(parseSupabaseEnv(validEnvironment)).toEqual(validEnvironment);
  });

  it('should reject a missing SUPABASE_URL', () => {
    expect(() =>
      parseSupabaseEnv({
        SUPABASE_PUBLISHABLE_KEY: validEnvironment.SUPABASE_PUBLISHABLE_KEY,
      }),
    ).toThrow();
  });

  it('should reject an invalid SUPABASE_URL', () => {
    expect(() =>
      parseSupabaseEnv({
        ...validEnvironment,
        SUPABASE_URL: 'invalid-url',
      }),
    ).toThrow();
  });

  it('should reject a missing SUPABASE_PUBLISHABLE_KEY', () => {
    expect(() =>
      parseSupabaseEnv({
        SUPABASE_URL: validEnvironment.SUPABASE_URL,
      }),
    ).toThrow();
  });

  it.each(['', 'invalid-key', 'sb_secret_test_key'])(
    'should reject an invalid publishable key: %s',
    (key) => {
      expect(() =>
        parseSupabaseEnv({
          ...validEnvironment,
          SUPABASE_PUBLISHABLE_KEY: key,
        }),
      ).toThrow();
    },
  );
});
