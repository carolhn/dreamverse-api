import { DataTypes, Model } from 'sequelize';
import type {
  CreationOptional,
  InferAttributes,
  InferCreationAttributes,
  Sequelize,
} from 'sequelize';

export class AccountDeletion extends Model<
  InferAttributes<AccountDeletion>,
  InferCreationAttributes<AccountDeletion>
> {
  declare userId: string;
  declare requestedAt: CreationOptional<Date>;
  declare completedAt: Date | null;
}

export function accountDeletionModel(sequelize: Sequelize): void {
  AccountDeletion.init(
    {
      userId: {
        type: DataTypes.UUID,
        primaryKey: true,
        allowNull: false,
      },
      requestedAt: {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: DataTypes.NOW,
      },
      completedAt: {
        type: DataTypes.DATE,
        allowNull: true,
        defaultValue: null,
      },
    },
    {
      sequelize,
      modelName: 'AccountDeletion',
      tableName: 'account_deletions',
      timestamps: false,
      underscored: true,
    },
  );
}
