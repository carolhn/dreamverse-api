import { Sequelize } from 'sequelize';

import { parseDatabaseEnv } from './database-env.js';

export function createDatabase(environment: NodeJS.ProcessEnv) {
  const env = parseDatabaseEnv(environment);

  return new Sequelize(env.DATABASE_URL, {
    dialect: 'postgres',
    logging: false,
    pool: {
      max: 5,
      min: 0,
      acquire: 5000,
      idle: 10000,
    },
  });
}
