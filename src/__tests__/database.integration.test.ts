import 'dotenv/config';

import { randomUUID } from 'node:crypto';
import type { Transaction } from 'sequelize';
import { Op, QueryTypes } from 'sequelize';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase } from '../config/database.js';
import { createMigrator } from '../migrations/migrator.js';
import { Conversation } from '../models/conversation.model.js';
import { DreamImage } from '../models/dream-image.model.js';
import { Dream } from '../models/dream.model.js';
import { startModels } from '../models/index.js';
import { Message } from '../models/message.model.js';
import { User } from '../models/user.model.js';

const databaseUrl = process.env.TEST_DATABASE_URL;

if (!databaseUrl || new URL(databaseUrl).pathname !== '/dreamverse_test') {
  throw new Error('A dedicated test database is required.');
}

const database = createDatabase({
  ...process.env,
  DATABASE_URL: databaseUrl,
});

async function withTransaction(
  callback: (transaction: Transaction) => Promise<void>,
): Promise<void> {
  const transaction = await database.transaction();

  try {
    await callback(transaction);
  } finally {
    await transaction.rollback();
  }
}

async function createUser(transaction: Transaction) {
  return User.create(
    {
      id: randomUUID(),
      email: `${randomUUID()}@example.com`,
      firstName: 'Test',
      lastName: 'User',
    },
    { transaction },
  );
}

async function createDream(
  userId: string,
  transaction: Transaction,
  savedAt: Date | null = new Date(),
) {
  return Dream.create(
    {
      userId,
      title: 'Flying dream',
      content: 'I dreamed that I was flying.',
      source: 'text',
      interpretation: {
        summary: 'A possible feeling of freedom.',
        emotions: ['Freedom'],
        followUpQuestion: 'How did you feel?',
      },
      savedAt,
    },
    { transaction },
  );
}

async function createDreamGraph(transaction: Transaction) {
  const user = await createUser(transaction);
  const dream = await createDream(user.id, transaction);

  const conversation = await Conversation.create(
    {
      dreamId: dream.id,
    },
    { transaction },
  );

  const message = await Message.create(
    {
      conversationId: conversation.id,
      role: 'assistant',
      content: 'How did you feel during the dream?',
      provider: 'groq',
      model: 'openai/gpt-oss-20b',
    },
    { transaction },
  );

  const image = await DreamImage.create(
    {
      dreamId: dream.id,
      messageId: message.id,
      storageKey: `test/${randomUUID()}.jpg`,
      mimeType: 'image/jpeg',
      provider: 'cloudflare',
      model: 'test-image-model',
    },
    { transaction },
  );

  return {
    user,
    dream,
    conversation,
    message,
    image,
  };
}

describe('Database integration', () => {
  beforeAll(async () => {
    await database.authenticate();

    const databases = await database.query<{ name: string }>('SELECT current_database() AS name', {
      type: QueryTypes.SELECT,
    });

    if (databases[0]?.name !== 'dreamverse_test') {
      throw new Error('Integration tests require dreamverse_test.');
    }

    const migrator = createMigrator(database);

    await migrator.up();

    startModels(database);
  });

  afterAll(async () => {
    await database.close();
  });

  it('should persist and retrieve related records', async () => {
    await withTransaction(async (transaction) => {
      const { user, dream, conversation, message, image } = await createDreamGraph(transaction);

      expect(await User.findByPk(user.id, { transaction })).not.toBeNull();

      expect(await Dream.findByPk(dream.id, { transaction })).not.toBeNull();

      expect(await Conversation.findByPk(conversation.id, { transaction })).not.toBeNull();

      expect(await Message.findByPk(message.id, { transaction })).not.toBeNull();

      expect(await DreamImage.findByPk(image.id, { transaction })).not.toBeNull();

      const savedDream = await Dream.findByPk(dream.id, {
        transaction,
      });

      expect(savedDream?.interpretation).toEqual(dream.interpretation);
    });
  });

  it('should reject duplicate user emails', async () => {
    await withTransaction(async (transaction) => {
      const user = await createUser(transaction);

      await expect(
        User.create(
          {
            id: randomUUID(),
            email: user.email,
            firstName: 'Duplicate',
          },
          { transaction },
        ),
      ).rejects.toMatchObject({
        name: 'SequelizeUniqueConstraintError',
      });
    });
  });

  it('should reject dreams without a valid owner', async () => {
    await withTransaction(async (transaction) => {
      await expect(createDream(randomUUID(), transaction)).rejects.toMatchObject({
        name: 'SequelizeForeignKeyConstraintError',
      });
    });
  });

  it('should delete dependent records when a dream is deleted', async () => {
    await withTransaction(async (transaction) => {
      const { user, dream, conversation, message, image } = await createDreamGraph(transaction);

      await dream.destroy({ transaction });

      expect(await Dream.findByPk(dream.id, { transaction })).toBeNull();

      expect(await Conversation.findByPk(conversation.id, { transaction })).toBeNull();

      expect(await Message.findByPk(message.id, { transaction })).toBeNull();

      expect(await DreamImage.findByPk(image.id, { transaction })).toBeNull();

      expect(await User.findByPk(user.id, { transaction })).not.toBeNull();
    });
  });

  it('should preserve a dream image when its message is deleted', async () => {
    await withTransaction(async (transaction) => {
      const { message, image } = await createDreamGraph(transaction);

      await message.destroy({ transaction });

      const savedImage = await DreamImage.findByPk(image.id, {
        transaction,
      });

      expect(savedImage).not.toBeNull();
      expect(savedImage?.messageId).toBeNull();
    });
  });

  it('should retrieve only dreams saved in the Dream Box', async () => {
    await withTransaction(async (transaction) => {
      const user = await createUser(transaction);

      const savedDream = await createDream(user.id, transaction);

      await createDream(user.id, transaction, null);

      const dreams = await Dream.findAll({
        where: {
          userId: user.id,
          savedAt: {
            [Op.ne]: null,
          },
        },
        transaction,
      });

      expect(dreams).toHaveLength(1);
      expect(dreams[0]?.id).toBe(savedDream.id);
    });
  });
});
