import { DataTypes, Model } from 'sequelize';
import type {
  CreationOptional,
  InferAttributes,
  InferCreationAttributes,
  Sequelize,
} from 'sequelize';

export type AiUsageScope = 'groq_text' | 'groq_transcription' | 'cloudflare';

export class AiUsageEntry extends Model<
  InferAttributes<AiUsageEntry>,
  InferCreationAttributes<AiUsageEntry>
> {
  declare id: CreationOptional<string>;
  declare scope: AiUsageScope;
  declare units: number;
  declare reservedAt: Date;
}

export function aiUsageModel(sequelize: Sequelize): void {
  AiUsageEntry.init(
    {
      id: {
        type: DataTypes.UUID,
        defaultValue: DataTypes.UUIDV4,
        primaryKey: true,
        allowNull: false,
      },
      scope: {
        type: DataTypes.STRING(32),
        allowNull: false,
        validate: {
          isIn: [['groq_text', 'groq_transcription', 'cloudflare']],
        },
      },
      units: {
        type: DataTypes.INTEGER,
        allowNull: false,
        validate: {
          isInt: true,
          min: 0,
        },
      },
      reservedAt: {
        type: DataTypes.DATE,
        allowNull: false,
      },
    },
    {
      sequelize,
      modelName: 'AiUsageEntry',
      tableName: 'ai_usage',
      timestamps: false,
      underscored: true,
      indexes: [
        {
          name: 'ai_usage_scope_reserved_at',
          fields: ['scope', 'reserved_at'],
        },
      ],
    },
  );
}
