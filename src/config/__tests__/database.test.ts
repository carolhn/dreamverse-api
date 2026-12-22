import { Sequelize } from 'sequelize';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createDatabase } from '../database.js';

vi.mock('sequelize', () => ({
  Sequelize: vi.fn(class {}),
}));

describe('createDatabase', () => {
  const databaseUrl = 'postgresql://test:test@localhost:5433/dreamverse_test';

  const certificate = 'test-ssl-certificate';

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Database configuration', () => {
    it('should configure a PostgreSQL database connection', () => {
      createDatabase({
        DATABASE_URL: databaseUrl,
      });

      expect(Sequelize).toHaveBeenCalledExactlyOnceWith(databaseUrl, {
        dialect: 'postgres',
        logging: false,
        pool: {
          max: 5,
          min: 0,
          acquire: 5000,
          idle: 10000,
        },
      });
    });

    it('should reject an invalid database configuration', () => {
      expect(() => createDatabase({})).toThrow(
        'DATABASE_URL must be a valid PostgreSQL connection URL',
      );

      expect(Sequelize).not.toHaveBeenCalled();
    });
  });

  describe('SSL configuration', () => {
    it('should configure the database without SSL by default', () => {
      createDatabase({
        DATABASE_URL: databaseUrl,
      });

      expect(Sequelize).toHaveBeenCalledWith(
        databaseUrl,
        expect.not.objectContaining({
          dialectOptions: expect.anything(),
        }),
      );
    });

    it('should enable SSL when a certificate is provided', () => {
      createDatabase({
        DATABASE_URL: databaseUrl,
        DATABASE_SSL_CA: certificate,
      });

      expect(Sequelize).toHaveBeenCalledWith(
        databaseUrl,
        expect.objectContaining({
          dialectOptions: {
            ssl: {
              ca: certificate,
              rejectUnauthorized: true,
            },
          },
        }),
      );
    });

    it('should trim whitespace from the SSL certificate', () => {
      createDatabase({
        DATABASE_URL: databaseUrl,
        DATABASE_SSL_CA: `  ${certificate}  `,
      });

      expect(Sequelize).toHaveBeenCalledWith(
        databaseUrl,
        expect.objectContaining({
          dialectOptions: {
            ssl: {
              ca: certificate,
              rejectUnauthorized: true,
            },
          },
        }),
      );
    });

    it.each(['', '   '])('should not enable SSL when the certificate is empty: "%s"', (value) => {
      createDatabase({
        DATABASE_URL: databaseUrl,
        DATABASE_SSL_CA: value,
      });

      expect(Sequelize).toHaveBeenCalledWith(
        databaseUrl,
        expect.not.objectContaining({
          dialectOptions: expect.anything(),
        }),
      );
    });
  });
});
