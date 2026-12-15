import type {
  CreationOptional,
  InferAttributes,
  InferCreationAttributes,
  Sequelize,
} from 'sequelize';
import { DataTypes, Model } from 'sequelize';

export class DreamImage extends Model<
  InferAttributes<DreamImage>,
  InferCreationAttributes<DreamImage>
> {
  declare id: CreationOptional<string>;
  declare dreamId: string;
  declare messageId: string | null;
  declare storageKey: string;
  declare mimeType: string;
  declare provider: string;
  declare model: string;
  declare createdAt: CreationOptional<Date>;
  declare updatedAt: CreationOptional<Date>;
}

export function dreamImageModel(sequelize: Sequelize): void {
  DreamImage.init(
    {
      id: {
        type: DataTypes.UUID,
        defaultValue: DataTypes.UUIDV4,
        primaryKey: true,
        allowNull: false,
      },
      dreamId: {
        type: DataTypes.UUID,
        allowNull: false,
      },
      messageId: {
        type: DataTypes.UUID,
        allowNull: true,
      },
      storageKey: {
        type: DataTypes.TEXT,
        allowNull: false,
        unique: true,
      },
      mimeType: {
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
      modelName: 'DreamImage',
      tableName: 'dream_images',
      timestamps: true,
      underscored: true,
      indexes: [
        {
          fields: ['dream_id'],
        },
        {
          fields: ['message_id'],
        },
      ],
    },
  );
}
