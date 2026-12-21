import { AccountDeletion, accountDeletionModel } from './account-deletion.model.js';
import { AiUsageEntry, aiUsageModel } from './ai-usage.model.js';
import { Conversation, conversationModel } from './conversation.model.js';
import { DreamImage, dreamImageModel } from './dream-image.model.js';
import { Dream, dreamModel } from './dream.model.js';
import { Message, messageModel } from './message.model.js';
import { User, userModel } from './user.model.js';
import type { Sequelize } from 'sequelize';

export function startModels(sequelize: Sequelize): void {
  userModel(sequelize);
  dreamModel(sequelize);
  conversationModel(sequelize);
  messageModel(sequelize);
  dreamImageModel(sequelize);
  aiUsageModel(sequelize);
  accountDeletionModel(sequelize);

  User.hasMany(Dream, {
    foreignKey: 'userId',
    as: 'dreams',
    onDelete: 'CASCADE',
    onUpdate: 'CASCADE',
  });

  Dream.belongsTo(User, {
    foreignKey: 'userId',
    as: 'user',
    onDelete: 'CASCADE',
    onUpdate: 'CASCADE',
  });

  Dream.hasMany(Conversation, {
    foreignKey: 'dreamId',
    as: 'conversations',
    onDelete: 'CASCADE',
    onUpdate: 'CASCADE',
  });

  Conversation.belongsTo(Dream, {
    foreignKey: 'dreamId',
    as: 'dream',
    onDelete: 'CASCADE',
    onUpdate: 'CASCADE',
  });

  Conversation.hasMany(Message, {
    foreignKey: 'conversationId',
    as: 'messages',
    onDelete: 'CASCADE',
    onUpdate: 'CASCADE',
  });

  Message.belongsTo(Conversation, {
    foreignKey: 'conversationId',
    as: 'conversation',
    onDelete: 'CASCADE',
    onUpdate: 'CASCADE',
  });

  Dream.hasMany(DreamImage, {
    foreignKey: 'dreamId',
    as: 'images',
    onDelete: 'CASCADE',
    onUpdate: 'CASCADE',
  });

  DreamImage.belongsTo(Dream, {
    foreignKey: 'dreamId',
    as: 'dream',
    onDelete: 'CASCADE',
    onUpdate: 'CASCADE',
  });

  Message.hasMany(DreamImage, {
    foreignKey: 'messageId',
    as: 'images',
    onDelete: 'SET NULL',
    onUpdate: 'CASCADE',
  });

  DreamImage.belongsTo(Message, {
    foreignKey: 'messageId',
    as: 'message',
    onDelete: 'SET NULL',
    onUpdate: 'CASCADE',
  });
}

export { AccountDeletion, AiUsageEntry, Conversation, Dream, DreamImage, Message, User };
