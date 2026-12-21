import { SequelizeStorage, Umzug } from 'umzug';
import * as initialSchema from './001-create-initial-schema.js';
import * as aiUsageSchema from './002-create-ai-usage.js';
import * as accountDeletionsSchema from './003-create-account-deletions.js';
import type { QueryInterface, Sequelize } from 'sequelize';

export function createMigrator(sequelize: Sequelize) {
  return new Umzug<QueryInterface>({
    migrations: [
      {
        name: '001-create-initial-schema',
        up: initialSchema.up,
        down: initialSchema.down,
      },
      {
        name: '002-create-ai-usage',
        up: aiUsageSchema.up,
        down: aiUsageSchema.down,
      },
      {
        name: '003-create-account-deletions',
        up: accountDeletionsSchema.up,
        down: accountDeletionsSchema.down,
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
