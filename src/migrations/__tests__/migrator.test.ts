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

  it('should register all migrations in the correct order', async () => {
    vi.spyOn(SequelizeStorage.prototype, 'executed').mockResolvedValue([]);

    const migrator = createMigrator(database);

    const pending = await migrator.pending();

    expect(pending.map((migration) => migration.name)).toEqual([
      '001-create-initial-schema',
      '002-create-ai-usage',
      '003-create-account-deletions',
    ]);
  });

  it('should identify the pending account deletion migration', async () => {
    vi.spyOn(SequelizeStorage.prototype, 'executed').mockResolvedValue([
      '001-create-initial-schema',
      '002-create-ai-usage',
    ]);

    const migrator = createMigrator(database);

    const pending = await migrator.pending();

    expect(pending).toHaveLength(1);

    expect(pending[0]?.name).toBe('003-create-account-deletions');
  });

  it('should identify all executed migrations', async () => {
    vi.spyOn(SequelizeStorage.prototype, 'executed').mockResolvedValue([
      '001-create-initial-schema',
      '002-create-ai-usage',
      '003-create-account-deletions',
    ]);

    const migrator = createMigrator(database);

    const executed = await migrator.executed();
    const pending = await migrator.pending();

    expect(executed).toHaveLength(3);
    expect(pending).toHaveLength(0);
  });
});
