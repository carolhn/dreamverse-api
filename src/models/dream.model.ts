import type {
  CreationOptional,
  InferAttributes,
  InferCreationAttributes,
  Sequelize,
} from 'sequelize';
import { DataTypes, Model } from 'sequelize';

export type DreamSource = 'text' | 'audio';

export class Dream extends Model<InferAttributes<Dream>, InferCreationAttributes<Dream>> {
  declare id: CreationOptional<string>;
  declare userId: string;
  declare title: string;
  declare content: string;
  declare source: DreamSource;
  declare interpretation: Record<string, unknown> | null;
  declare dreamedAt: string | null;
  declare savedAt: Date | null;
  declare createdAt: CreationOptional<Date>;
  declare updatedAt: CreationOptional<Date>;
}

export function dreamModel(sequelize: Sequelize): void {
  Dream.init(
    {
      id: {
        type: DataTypes.UUID,
        defaultValue: DataTypes.UUIDV4,
        primaryKey: true,
        allowNull: false,
      },
      userId: {
        type: DataTypes.UUID,
        allowNull: false,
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
      dreamedAt: {
        type: DataTypes.DATEONLY,
        allowNull: true,
      },
      savedAt: {
        type: DataTypes.DATE,
        allowNull: true,
      },
      createdAt: {
        type: DataTypes.DATE,
        allowNull: false,
      },
      updatedAt: {
        type: DataTypes.DATE,
        allowNull: false,
      },
    },
    {
      sequelize,
      modelName: 'Dream',
      tableName: 'dreams',
      timestamps: true,
      underscored: true,
      indexes: [
        {
          fields: ['user_id', 'saved_at'],
        },
      ],
    },
  );
}
