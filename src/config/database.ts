import { Sequelize } from 'sequelize';
import { parseDatabaseEnv } from './env.js';

export function createDatabase(environment: NodeJS.ProcessEnv) {
  const env = parseDatabaseEnv(environment);

  const sslCa = environment.DATABASE_SSL_CA?.trim();

  return new Sequelize(env.DATABASE_URL, {
    dialect: 'postgres',
    logging: false,

    ...(sslCa
      ? {
          dialectOptions: {
            ssl: {
              ca: sslCa,
              rejectUnauthorized: true,
            },
          },
        }
      : {}),

    pool: {
      max: 5,
      min: 0,
      acquire: 5000,
      idle: 10000,
    },
  });
}
