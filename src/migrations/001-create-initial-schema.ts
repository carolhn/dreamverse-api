import { DataTypes, Sequelize } from 'sequelize';
import type { QueryInterface } from 'sequelize';

type MigrationContext = {
  context: QueryInterface;
};

function uuidPrimaryKey() {
  return {
    type: DataTypes.UUID,
    primaryKey: true,
    allowNull: false,
    defaultValue: Sequelize.literal('gen_random_uuid()'),
  };
}

function timestamps() {
  return {
    created_at: {
      type: DataTypes.DATE,
      allowNull: false,
    },
    updated_at: {
      type: DataTypes.DATE,
      allowNull: false,
    },
  };
}

export async function up({ context }: MigrationContext): Promise<void> {
  await context.sequelize.transaction(async (transaction) => {
    await context.createTable(
      'users',
      {
        id: {
          type: DataTypes.UUID,
          primaryKey: true,
          allowNull: false,
        },
        email: {
          type: DataTypes.STRING(255),
          allowNull: false,
          unique: true,
        },
        first_name: {
          type: DataTypes.STRING(100),
          allowNull: false,
        },
        last_name: {
          type: DataTypes.STRING(100),
          allowNull: true,
        },
        avatar_url: {
          type: DataTypes.TEXT,
          allowNull: true,
        },
        ...timestamps(),
      },
      { transaction },
    );

    await context.createTable(
      'dreams',
      {
        id: uuidPrimaryKey(),
        user_id: {
          type: DataTypes.UUID,
          allowNull: false,
          references: {
            model: 'users',
            key: 'id',
          },
          onDelete: 'CASCADE',
          onUpdate: 'CASCADE',
        },
        title: {
          type: DataTypes.STRING(255),
          allowNull: false,
        },
        content: {
          type: DataTypes.TEXT,
          allowNull: false,
        },
        source: {
          type: DataTypes.ENUM('text', 'audio'),
          allowNull: false,
        },
        interpretation: {
          type: DataTypes.JSONB,
          allowNull: true,
        },
        dreamed_at: {
          type: DataTypes.DATEONLY,
          allowNull: true,
        },
        saved_at: {
          type: DataTypes.DATE,
          allowNull: true,
        },
        ...timestamps(),
      },
      { transaction },
    );

    await context.createTable(
      'conversations',
      {
        id: uuidPrimaryKey(),
        dream_id: {
          type: DataTypes.UUID,
          allowNull: false,
          references: {
            model: 'dreams',
            key: 'id',
          },
          onDelete: 'CASCADE',
          onUpdate: 'CASCADE',
        },
        ...timestamps(),
      },
      { transaction },
    );

    await context.createTable(
      'messages',
      {
        id: uuidPrimaryKey(),
        conversation_id: {
          type: DataTypes.UUID,
          allowNull: false,
          references: {
            model: 'conversations',
            key: 'id',
          },
          onDelete: 'CASCADE',
          onUpdate: 'CASCADE',
        },
        role: {
          type: DataTypes.ENUM('user', 'assistant'),
          allowNull: false,
        },
        content: {
          type: DataTypes.TEXT,
          allowNull: false,
        },
        provider: {
          type: DataTypes.STRING(50),
          allowNull: true,
        },
        model: {
          type: DataTypes.STRING(100),
          allowNull: true,
        },
        ...timestamps(),
      },
      { transaction },
    );

    await context.createTable(
      'dream_images',
      {
        id: uuidPrimaryKey(),
        dream_id: {
          type: DataTypes.UUID,
          allowNull: false,
          references: {
            model: 'dreams',
            key: 'id',
          },
          onDelete: 'CASCADE',
          onUpdate: 'CASCADE',
        },
        message_id: {
          type: DataTypes.UUID,
          allowNull: true,
          references: {
            model: 'messages',
            key: 'id',
          },
          onDelete: 'SET NULL',
          onUpdate: 'CASCADE',
        },
        storage_key: {
          type: DataTypes.TEXT,
          allowNull: false,
          unique: true,
        },
        mime_type: {
          type: DataTypes.STRING(50),
          allowNull: false,
        },
        provider: {
          type: DataTypes.STRING(50),
          allowNull: false,
        },
        model: {
          type: DataTypes.STRING(100),
          allowNull: false,
        },
        ...timestamps(),
      },
      { transaction },
    );

    await context.addIndex('dreams', ['user_id', 'saved_at'], {
      name: 'dreams_user_id_saved_at',
      transaction,
    });

    await context.addIndex('conversations', ['dream_id'], {
      name: 'conversations_dream_id',
      transaction,
    });

    await context.addIndex('messages', ['conversation_id', 'created_at'], {
      name: 'messages_conversation_id_created_at',
      transaction,
    });

    await context.addIndex('dream_images', ['dream_id'], {
      name: 'dream_images_dream_id',
      transaction,
    });

    await context.addIndex('dream_images', ['message_id'], {
      name: 'dream_images_message_id',
      transaction,
    });
  });
}

export async function down({ context }: MigrationContext): Promise<void> {
  await context.sequelize.transaction(async (transaction) => {
    await context.dropTable('dream_images', { transaction });
    await context.dropTable('messages', { transaction });
    await context.dropTable('conversations', { transaction });
    await context.dropTable('dreams', { transaction });
    await context.dropTable('users', { transaction });

    await context.sequelize.query('DROP TYPE IF EXISTS "public"."enum_messages_role";', {
      transaction,
    });

    await context.sequelize.query('DROP TYPE IF EXISTS "public"."enum_dreams_source";', {
      transaction,
    });
  });
}
