import { describe, expect, it } from 'vitest';

import { parseEnv } from './env.js';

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
