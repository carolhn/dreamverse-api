import { SequelizeStorage, Umzug } from 'umzug';
import * as initialSchema from './001-create-initial-schema.js';
import type { QueryInterface, Sequelize } from 'sequelize';

export function createMigrator(sequelize: Sequelize) {
  return new Umzug<QueryInterface>({
    migrations: [
      {
        name: '001-create-initial-schema',
        up: initialSchema.up,
        down: initialSchema.down,
      },
    ],
    context: sequelize.getQueryInterface(),
    storage: new SequelizeStorage({
      sequelize,
      tableName: 'schema_migrations',
    }),
    logger: console,
  });
}
