import { randomUUID } from 'node:crypto';
import { Sequelize } from 'sequelize';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  AccountDeletion,
  AiUsageEntry,
  Conversation,
  Dream,
  DreamImage,
  Message,
  startModels,
  User,
} from '../index.js';
import type { AiUsageScope } from '../ai-usage.model.js';

describe('Database models', () => {
  const database = new Sequelize('postgresql://test:test@localhost:5432/dreamverse_test', {
    dialect: 'postgres',
    logging: false,
  });

  beforeAll(() => {
    startModels(database);
  });

  afterAll(async () => {
    await database.close();
  });

  describe('Model initialization', () => {
    it.each([
      [User, 'users'],
      [Dream, 'dreams'],
      [Conversation, 'conversations'],
      [Message, 'messages'],
      [DreamImage, 'dream_images'],
      [AiUsageEntry, 'ai_usage'],
      [AccountDeletion, 'account_deletions'],
    ] as const)('should initialize the %s model', (model, tableName) => {
      expect(model.getTableName()).toBe(tableName);
      expect(model.sequelize).toBe(database);
    });
  });

  describe('User model', () => {
    it('should use the external user identifier', () => {
      const attributes = User.getAttributes();

      expect(attributes.id.primaryKey).toBe(true);
      expect(attributes.id.defaultValue).toBeUndefined();
    });

    it('should require a unique email', () => {
      const attributes = User.getAttributes();

      expect(attributes.email.allowNull).toBe(false);
      expect(attributes.email.unique).toBe(true);
    });

    it('should map attributes to snake_case columns', () => {
      const attributes = User.getAttributes();

      expect(attributes.firstName.field).toBe('first_name');
      expect(attributes.lastName.field).toBe('last_name');
      expect(attributes.avatarUrl.field).toBe('avatar_url');
      expect(attributes.createdAt.field).toBe('created_at');
      expect(attributes.updatedAt.field).toBe('updated_at');
    });

    it('should validate a user with optional fields omitted', async () => {
      const user = User.build({
        id: randomUUID(),
        email: 'user@example.com',
        firstName: 'Test',
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      await expect(user.validate()).resolves.toBeDefined();
    });

    it('should reject an invalid email', async () => {
      const user = User.build({
        id: randomUUID(),
        email: 'invalid-email',
        firstName: 'Test',
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      await expect(user.validate()).rejects.toMatchObject({
        name: 'SequelizeValidationError',
        errors: expect.arrayContaining([
          expect.objectContaining({
            path: 'email',
          }),
        ]),
      });
    });
  });

  describe('Dream model', () => {
    it('should generate a UUID automatically', () => {
      const dream = Dream.build({
        userId: randomUUID(),
        title: 'Flying dream',
        content: 'I dreamed that I was flying.',
        source: 'text',
      });

      expect(dream.id).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
      );
    });

    it('should require an owner and dream content', () => {
      const attributes = Dream.getAttributes();

      expect(attributes.userId.allowNull).toBe(false);
      expect(attributes.content.allowNull).toBe(false);
      expect(attributes.title.allowNull).toBe(false);
    });

    it('should allow optional dream information', () => {
      const attributes = Dream.getAttributes();

      expect(attributes.interpretation.allowNull).toBe(true);
      expect(attributes.dreamedAt.allowNull).toBe(true);
      expect(attributes.savedAt.allowNull).toBe(true);
    });
  });

  describe('Conversation model', () => {
    it('should require an associated dream', () => {
      const attributes = Conversation.getAttributes();

      expect(attributes.dreamId.allowNull).toBe(false);
      expect(attributes.dreamId.field).toBe('dream_id');
    });
  });

  describe('Message model', () => {
    it('should require a conversation, role and content', () => {
      const attributes = Message.getAttributes();

      expect(attributes.conversationId.allowNull).toBe(false);
      expect(attributes.role.allowNull).toBe(false);
      expect(attributes.content.allowNull).toBe(false);
    });

    it('should allow optional AI provider information', () => {
      const attributes = Message.getAttributes();

      expect(attributes.provider.allowNull).toBe(true);
      expect(attributes.model.allowNull).toBe(true);
    });
  });

  describe('DreamImage model', () => {
    it('should require a dream and unique storage key', () => {
      const attributes = DreamImage.getAttributes();

      expect(attributes.dreamId.allowNull).toBe(false);
      expect(attributes.storageKey.allowNull).toBe(false);
      expect(attributes.storageKey.unique).toBe(true);
    });

    it('should allow an image without an associated message', () => {
      const attributes = DreamImage.getAttributes();

      expect(attributes.messageId.allowNull).toBe(true);
    });
  });

  describe('AiUsageEntry model', () => {
    it('should generate a UUID automatically', () => {
      const entry = AiUsageEntry.build({
        scope: 'groq_text',
        units: 100,
        reservedAt: new Date(),
      });

      expect(entry.id).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
      );
    });

    it('should require usage scope, units and reservation date', () => {
      const attributes = AiUsageEntry.getAttributes();

      expect(attributes.scope.allowNull).toBe(false);
      expect(attributes.units.allowNull).toBe(false);
      expect(attributes.reservedAt.allowNull).toBe(false);
    });

    it('should map reservation date to the correct database column', () => {
      const attributes = AiUsageEntry.getAttributes();

      expect(attributes.reservedAt.field).toBe('reserved_at');
    });

    it.each(['groq_text', 'groq_transcription', 'cloudflare'] as const)(
      'should accept the %s usage scope',
      async (scope) => {
        const entry = AiUsageEntry.build({
          scope,
          units: 100,
          reservedAt: new Date(),
        });

        await expect(entry.validate()).resolves.toBeDefined();
      },
    );

    it('should accept zero usage units', async () => {
      const entry = AiUsageEntry.build({
        scope: 'groq_text',
        units: 0,
        reservedAt: new Date(),
      });

      await expect(entry.validate()).resolves.toBeDefined();
    });

    it('should reject invalid usage scopes', async () => {
      const entry = AiUsageEntry.build({
        scope: 'invalid' as AiUsageScope,
        units: 100,
        reservedAt: new Date(),
      });

      await expect(entry.validate()).rejects.toMatchObject({
        name: 'SequelizeValidationError',
      });
    });

    it.each([-1, -100, 1.5])('should reject invalid usage units: %s', async (units) => {
      const entry = AiUsageEntry.build({
        scope: 'cloudflare',
        units,
        reservedAt: new Date(),
      });

      await expect(entry.validate()).rejects.toMatchObject({
        name: 'SequelizeValidationError',
      });
    });

    it('should not include automatic timestamps', () => {
      const attributes = AiUsageEntry.getAttributes();

      expect(attributes).not.toHaveProperty('createdAt');
      expect(attributes).not.toHaveProperty('updatedAt');
    });

    it('should register the usage lookup index', () => {
      expect(AiUsageEntry.options.indexes).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            name: 'ai_usage_scope_reserved_at',
            fields: ['scope', 'reserved_at'],
          }),
        ]),
      );
    });
  });

  describe('Model relationships', () => {
    it.each([
      [User, 'dreams', 'HasMany', 'userId', Dream],
      [Dream, 'user', 'BelongsTo', 'userId', User],
      [Dream, 'conversations', 'HasMany', 'dreamId', Conversation],
      [Conversation, 'dream', 'BelongsTo', 'dreamId', Dream],
      [Conversation, 'messages', 'HasMany', 'conversationId', Message],
      [Message, 'conversation', 'BelongsTo', 'conversationId', Conversation],
      [Dream, 'images', 'HasMany', 'dreamId', DreamImage],
      [DreamImage, 'dream', 'BelongsTo', 'dreamId', Dream],
      [Message, 'images', 'HasMany', 'messageId', DreamImage],
      [DreamImage, 'message', 'BelongsTo', 'messageId', Message],
    ] as const)(
      'should configure %s association %s',
      (model, alias, associationType, foreignKey, target) => {
        const association = model.associations[alias];

        expect(association).toMatchObject({
          associationType,
          foreignKey,
        });

        expect(association?.target).toBe(target);
      },
    );
  });

  describe('Referential integrity configuration', () => {
    it('should configure cascade deletion for dependent records', () => {
      expect(Dream.getAttributes().userId.onDelete).toBe('CASCADE');
      expect(Conversation.getAttributes().dreamId.onDelete).toBe('CASCADE');
      expect(Message.getAttributes().conversationId.onDelete).toBe('CASCADE');
      expect(DreamImage.getAttributes().dreamId.onDelete).toBe('CASCADE');
    });

    it('should preserve images when their message is deleted', () => {
      expect(DreamImage.getAttributes().messageId.onDelete).toBe('SET NULL');
    });
  });

  describe('AccountDeletion model', () => {
    it('should use the external user identifier as primary key', () => {
      const attributes = AccountDeletion.getAttributes();

      expect(attributes.userId.primaryKey).toBe(true);
      expect(attributes.userId.allowNull).toBe(false);
      expect(attributes.userId.defaultValue).toBeUndefined();
    });

    it('should map attributes to snake_case columns', () => {
      const attributes = AccountDeletion.getAttributes();

      expect(attributes.userId.field).toBe('user_id');
      expect(attributes.requestedAt.field).toBe('requested_at');
      expect(attributes.completedAt.field).toBe('completed_at');
    });

    it('should create a pending account deletion request', async () => {
      const deletion = AccountDeletion.build({
        userId: randomUUID(),
      });

      expect(deletion.requestedAt).toBeInstanceOf(Date);
      expect(deletion.completedAt).toBeNull();

      await expect(deletion.validate()).resolves.toBeDefined();
    });

    it('should support completed account deletion requests', async () => {
      const requestedAt = new Date('2026-12-21T12:00:00.000Z');

      const completedAt = new Date('2026-12-21T12:01:00.000Z');

      const deletion = AccountDeletion.build({
        userId: randomUUID(),
        requestedAt,
        completedAt,
      });

      expect(deletion.requestedAt).toEqual(requestedAt);
      expect(deletion.completedAt).toEqual(completedAt);

      await expect(deletion.validate()).resolves.toBeDefined();
    });

    it('should not depend on the user model', () => {
      const attributes = AccountDeletion.getAttributes();

      expect(attributes.userId.references).toBeUndefined();
      expect(AccountDeletion.associations).toEqual({});
    });

    it('should not include automatic timestamps', () => {
      const attributes = AccountDeletion.getAttributes();

      expect(attributes).not.toHaveProperty('createdAt');
      expect(attributes).not.toHaveProperty('updatedAt');
    });
  });
});
