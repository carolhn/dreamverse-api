import { Sequelize } from 'sequelize';
import { SequelizeStorage } from 'umzug';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';

import { createMigrator } from '../migrator.js';

describe('Database migrator', () => {
  const database = new Sequelize('postgresql://test:test@localhost:5432/dreamverse_test', {
    dialect: 'postgres',
    logging: false,
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await database.close();
  });

  it('should register the initial schema migration', async () => {
    vi.spyOn(SequelizeStorage.prototype, 'executed').mockResolvedValue([]);

    const migrator = createMigrator(database);

    const pending = await migrator.pending();

    expect(pending).toHaveLength(1);
    expect(pending[0]?.name).toBe('001-create-initial-schema');
  });

  it('should identify an already executed migration', async () => {
    vi.spyOn(SequelizeStorage.prototype, 'executed').mockResolvedValue([
      '001-create-initial-schema',
    ]);

    const migrator = createMigrator(database);

    const executed = await migrator.executed();
    const pending = await migrator.pending();

    expect(executed).toHaveLength(1);
    expect(executed[0]?.name).toBe('001-create-initial-schema');
    expect(pending).toHaveLength(0);
  });
});
