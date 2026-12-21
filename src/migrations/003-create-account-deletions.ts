import { DataTypes, Sequelize } from 'sequelize';
import type { QueryInterface } from 'sequelize';

type MigrationContext = {
  context: QueryInterface;
};

export async function up({ context }: MigrationContext): Promise<void> {
  await context.sequelize.transaction(async (transaction) => {
    await context.createTable(
      'account_deletions',
      {
        user_id: {
          type: DataTypes.UUID,
          primaryKey: true,
          allowNull: false,
        },

        requested_at: {
          type: DataTypes.DATE,
          allowNull: false,
          defaultValue: Sequelize.literal('CURRENT_TIMESTAMP'),
        },

        completed_at: {
          type: DataTypes.DATE,
          allowNull: true,
        },
      },
      { transaction },
    );
  });
}

export async function down({ context }: MigrationContext): Promise<void> {
  await context.sequelize.transaction(async (transaction) => {
    await context.dropTable('account_deletions', { transaction });
  });
}
