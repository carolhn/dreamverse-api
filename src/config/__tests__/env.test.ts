import { inspect } from 'util';
import { describe, expect, it } from 'vitest';
import {
  parseAiEnv,
  parseDatabaseEnv,
  parseEnv,
  parseSecurityEnv,
  parseStorageEnv,
  parseSupabaseEnv,
} from '../env.js';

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

describe('parseAiEnv', () => {
  const validEnvironment = {
    GROQ_API_KEY: 'test-groq-key',
    CLOUDFLARE_ACCOUNT_ID: 'test-account-id',
    CLOUDFLARE_API_TOKEN: 'test-cloudflare-token',
  };

  it('should parse AI environment variables with default values', () => {
    const result = parseAiEnv(validEnvironment);

    expect(result).toMatchObject({
      ...validEnvironment,
      AI_USAGE_LIMIT_PERCENTAGE: 90,
      AI_REQUEST_TIMEOUT_MS: 15000,
      AI_MAX_INPUT_CHARS: 12000,
      AI_MAX_OUTPUT_TOKENS: 2048,
      GROQ_MODEL: 'openai/gpt-oss-20b',
      GROQ_REQUESTS_PER_MINUTE: 10,
      GROQ_REQUESTS_PER_DAY: 100,
      GROQ_TOKENS_PER_MINUTE: 8000,
      GROQ_TOKENS_PER_DAY: 200000,
      CLOUDFLARE_MODEL: '@cf/openai/gpt-oss-20b',
      CLOUDFLARE_NEURONS_PER_DAY: 10000,
      CLOUDFLARE_INPUT_NEURONS_PER_MILLION_TOKENS: 18182,
      CLOUDFLARE_OUTPUT_NEURONS_PER_MILLION_TOKENS: 27273,
      AUDIO_MAX_FILE_SIZE_BYTES: 5242880,
      AUDIO_MAX_DURATION_SECONDS: 120,
      GROQ_TRANSCRIPTION_MODEL: 'whisper-large-v3-turbo',
      GROQ_TRANSCRIPTION_TIMEOUT_MS: 30000,
      GROQ_TRANSCRIPTION_REQUESTS_PER_MINUTE: 10,
      GROQ_TRANSCRIPTION_REQUESTS_PER_DAY: 100,
      GROQ_AUDIO_SECONDS_PER_HOUR: 1800,
      GROQ_AUDIO_SECONDS_PER_DAY: 7200,
      CLOUDFLARE_IMAGE_MODEL: '@cf/black-forest-labs/flux-1-schnell',
      CLOUDFLARE_IMAGE_TIMEOUT_MS: 60000,
      CLOUDFLARE_IMAGE_NEURONS_PER_REQUEST: 100,
    });
  });

  it('should accept custom AI configuration', () => {
    const result = parseAiEnv({
      ...validEnvironment,
      AI_USAGE_LIMIT_PERCENTAGE: '80',
      AI_REQUEST_TIMEOUT_MS: '5000',
    });

    expect(result.AI_USAGE_LIMIT_PERCENTAGE).toBe(80);
    expect(result.AI_REQUEST_TIMEOUT_MS).toBe(5000);
  });

  it.each(['GROQ_API_KEY', 'CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_API_TOKEN'])(
    'should reject missing credential %s',
    (field) => {
      expect(() =>
        parseAiEnv({
          ...validEnvironment,
          [field]: undefined,
        }),
      ).toThrow(`Invalid AI configuration: ${field}`);
    },
  );

  it.each(['0', '-1', '101', '90.5', 'invalid'])(
    'should reject invalid usage percentage %s',
    (percentage) => {
      expect(() =>
        parseAiEnv({
          ...validEnvironment,
          AI_USAGE_LIMIT_PERCENTAGE: percentage,
        }),
      ).toThrow('Invalid AI configuration: AI_USAGE_LIMIT_PERCENTAGE');
    },
  );

  it('should not expose credentials in validation errors', () => {
    expect(() =>
      parseAiEnv({
        ...validEnvironment,
        AI_REQUEST_TIMEOUT_MS: '-1',
      }),
    ).toThrow(/^Invalid AI configuration: AI_REQUEST_TIMEOUT_MS$/);
  });

  it.each([
    { field: 'AUDIO_MAX_FILE_SIZE_BYTES', value: '0' },
    { field: 'AUDIO_MAX_FILE_SIZE_BYTES', value: '25000001' },
    { field: 'AUDIO_MAX_DURATION_SECONDS', value: '-1' },
    { field: 'GROQ_TRANSCRIPTION_MODEL', value: '' },
    { field: 'GROQ_TRANSCRIPTION_TIMEOUT_MS', value: '0' },
    { field: 'GROQ_TRANSCRIPTION_REQUESTS_PER_MINUTE', value: '-1' },
    { field: 'GROQ_TRANSCRIPTION_REQUESTS_PER_DAY', value: '0' },
    { field: 'GROQ_AUDIO_SECONDS_PER_HOUR', value: '0' },
    { field: 'GROQ_AUDIO_SECONDS_PER_DAY', value: 'invalid' },
    {
      field: 'CLOUDFLARE_IMAGE_MODEL',
      value: 'invalid-model',
    },
    {
      field: 'CLOUDFLARE_IMAGE_TIMEOUT_MS',
      value: '0',
    },
    {
      field: 'CLOUDFLARE_IMAGE_NEURONS_PER_REQUEST',
      value: '99',
    },
  ])('should reject invalid $field configuration', ({ field, value }) => {
    expect(() =>
      parseAiEnv({
        ...validEnvironment,
        [field]: value,
      }),
    ).toThrow(`Invalid AI configuration: ${field}`);
  });
});

describe('parseSecurityEnv', () => {
  const validEnvironment = {
    CORS_ALLOWED_ORIGINS: 'http://localhost:3000,http://localhost:5173',
  };

  it('should parse security configuration with default values', () => {
    expect(parseSecurityEnv(validEnvironment)).toEqual({
      ...validEnvironment,
      AUTH_RATE_LIMIT_WINDOW_MS: 900_000,
      AUTH_RATE_LIMIT_MAX: 20,
      AI_RATE_LIMIT_WINDOW_MS: 60_000,
      AI_RATE_LIMIT_MAX: 15,
    });
  });

  it('should accept custom rate limit configuration', () => {
    const result = parseSecurityEnv({
      ...validEnvironment,
      AUTH_RATE_LIMIT_WINDOW_MS: '60000',
      AUTH_RATE_LIMIT_MAX: '10',
      AI_RATE_LIMIT_WINDOW_MS: '30000',
      AI_RATE_LIMIT_MAX: '5',
    });

    expect(result).toEqual({
      ...validEnvironment,
      AUTH_RATE_LIMIT_WINDOW_MS: 60_000,
      AUTH_RATE_LIMIT_MAX: 10,
      AI_RATE_LIMIT_WINDOW_MS: 30_000,
      AI_RATE_LIMIT_MAX: 5,
    });
  });

  it('should accept HTTPS origins', () => {
    const result = parseSecurityEnv({
      CORS_ALLOWED_ORIGINS: 'https://dreamverse.example.com',
    });

    expect(result.CORS_ALLOWED_ORIGINS).toBe('https://dreamverse.example.com');
  });

  it('should reject missing CORS origins', () => {
    expect(() => parseSecurityEnv({})).toThrow(
      'Invalid security configuration: CORS_ALLOWED_ORIGINS',
    );
  });

  it.each([
    '',
    '*',
    'invalid-url',
    'ftp://example.com',
    'https://example.com/path',
    'https://example.com?query=value',
    'https://example.com/',
    'https://example.com,invalid-url',
  ])('should reject invalid CORS origins: %s', (origins) => {
    expect(() =>
      parseSecurityEnv({
        CORS_ALLOWED_ORIGINS: origins,
      }),
    ).toThrow('Invalid security configuration: CORS_ALLOWED_ORIGINS');
  });

  it.each([
    'AUTH_RATE_LIMIT_WINDOW_MS',
    'AUTH_RATE_LIMIT_MAX',
    'AI_RATE_LIMIT_WINDOW_MS',
    'AI_RATE_LIMIT_MAX',
  ])('should reject invalid rate limit configuration: %s', (field) => {
    expect(() =>
      parseSecurityEnv({
        ...validEnvironment,
        [field]: '0',
      }),
    ).toThrow(`Invalid security configuration: ${field}`);
  });
});

describe('Environment sensitive data protection', () => {
  const secret = 'test-sensitive-credential';

  it.each([
    {
      name: 'application',
      parse: () =>
        parseEnv({
          APP_ENV: 'dev',
          PORT: secret,
        }),
      message: 'Invalid application configuration: PORT',
    },
    {
      name: 'database',
      parse: () =>
        parseDatabaseEnv({
          DATABASE_URL: `mysql://user:${secret}@localhost:5433/database`,
        }),
      message: 'DATABASE_URL must be a valid PostgreSQL connection URL',
    },
    {
      name: 'Supabase',
      parse: () =>
        parseSupabaseEnv({
          SUPABASE_URL: 'https://example.supabase.co',
          SUPABASE_PUBLISHABLE_KEY: secret,
        }),
      message: 'Invalid Supabase configuration: SUPABASE_PUBLISHABLE_KEY',
    },
    {
      name: 'AI',
      parse: () =>
        parseAiEnv({
          GROQ_API_KEY: secret,
          CLOUDFLARE_ACCOUNT_ID: 'test-account-id',
          CLOUDFLARE_API_TOKEN: secret,
          AI_REQUEST_TIMEOUT_MS: 'invalid',
        }),
      message: 'Invalid AI configuration: AI_REQUEST_TIMEOUT_MS',
    },
    {
      name: 'storage',
      parse: () =>
        parseStorageEnv({
          SUPABASE_URL: 'https://example.supabase.co',
          SUPABASE_SECRET_KEY: secret,
        }),
      message: 'Invalid storage configuration: SUPABASE_SECRET_KEY',
    },
    {
      name: 'security',
      parse: () =>
        parseSecurityEnv({
          CORS_ALLOWED_ORIGINS: secret,
        }),
      message: 'Invalid security configuration: CORS_ALLOWED_ORIGINS',
    },
  ])('should sanitize $name configuration errors', ({ parse, message }) => {
    expect.assertions(4);

    try {
      parse();
    } catch (error) {
      expect(error).toBeInstanceOf(Error);

      expect(error).toHaveProperty('message', message);

      expect(error).not.toHaveProperty('cause');

      expect(inspect(error, { depth: null })).not.toContain(secret);
    }
  });
});
