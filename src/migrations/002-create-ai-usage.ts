import { DataTypes, Sequelize } from 'sequelize';
import type { QueryInterface } from 'sequelize';

type MigrationContext = {
  context: QueryInterface;
};

export async function up({ context }: MigrationContext): Promise<void> {
  await context.sequelize.transaction(async (transaction) => {
    await context.createTable(
      'ai_usage',
      {
        id: {
          type: DataTypes.UUID,
          primaryKey: true,
          allowNull: false,
          defaultValue: Sequelize.literal('gen_random_uuid()'),
        },

        scope: {
          type: DataTypes.STRING(32),
          allowNull: false,
        },

        units: {
          type: DataTypes.INTEGER,
          allowNull: false,
        },

        reserved_at: {
          type: DataTypes.DATE,
          allowNull: false,
        },
      },
      { transaction },
    );

    await context.sequelize.query(
      `ALTER TABLE ai_usage
        ADD CONSTRAINT ai_usage_valid_scope
        CHECK (scope IN ('groq_text', 'groq_transcription', 'cloudflare')),
        ADD CONSTRAINT ai_usage_valid_units
        CHECK (units >= 0);`,
      { transaction },
    );

    await context.addIndex('ai_usage', ['scope', 'reserved_at'], {
      name: 'ai_usage_scope_reserved_at',
      transaction,
    });
  });
}

export async function down({ context }: MigrationContext): Promise<void> {
  await context.sequelize.transaction(async (transaction) => {
    await context.dropTable('ai_usage', { transaction });
  });
}
