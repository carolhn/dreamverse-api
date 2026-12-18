import 'dotenv/config';

import { randomUUID } from 'node:crypto';
import type { Transaction } from 'sequelize';
import { Op, QueryTypes } from 'sequelize';

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createDatabase } from '../config/database.js';
import { createMigrator } from '../migrations/migrator.js';

import { Conversation } from '../models/conversation.model.js';
import { DreamImage } from '../models/dream-image.model.js';
import { Dream } from '../models/dream.model.js';
import { startModels } from '../models/index.js';
import { Message, type MessageRole } from '../models/message.model.js';
import { User } from '../models/user.model.js';

import type { SaveDreamInput } from '../schemas/dream-box.schemas.js';

import { deleteDream, getDream, listDreams, saveDream } from '../services/dream-box.service.js';

const databaseUrl = process.env.TEST_DATABASE_URL;

if (!databaseUrl || new URL(databaseUrl).pathname !== '/dreamverse_test') {
  throw new Error('A dedicated test database is required.');
}

const database = createDatabase({
  ...process.env,
  DATABASE_URL: databaseUrl,
});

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

describe('Dream Box integration', () => {
  let ownerId: string;
  let anotherUserId: string;

  const input: SaveDreamInput = {
    content: 'I dreamed that I was falling from a high place.',
    source: 'text',
    dreamedAt: '2026-12-18',
    result: {
      title: 'Falling and support',
      interpretation: {
        summary: 'Falling may symbolize vulnerability.',
        emotions: ['Fear', 'Relief'],
        followUpQuestion: 'How did you feel during the dream?',
      },
    },
    history: [
      {
        role: 'user',
        content: 'I felt scared.',
      },
      {
        role: 'assistant',
        content: 'This may reflect vulnerability.',
      },
    ],
  };

  beforeEach(async () => {
    ownerId = randomUUID();
    anotherUserId = randomUUID();

    await User.bulkCreate([
      {
        id: ownerId,
        email: `${ownerId}@example.com`,
        firstName: 'Dream',
        lastName: 'Owner',
      },
      {
        id: anotherUserId,
        email: `${anotherUserId}@example.com`,
        firstName: 'Another',
        lastName: 'User',
      },
    ]);
  });

  afterEach(async () => {
    await User.destroy({
      where: {
        id: {
          [Op.in]: [ownerId, anotherUserId],
        },
      },
    });
  });

  it('should persist a dream with its interpretation and conversation', async () => {
    const result = await saveDream(ownerId, input);

    const dream = await Dream.findByPk(result.id);

    expect(dream).not.toBeNull();
    expect(dream?.userId).toBe(ownerId);
    expect(dream?.title).toBe(input.result.title);
    expect(dream?.content).toBe(input.content);
    expect(dream?.source).toBe(input.source);
    expect(dream?.dreamedAt).toBe(input.dreamedAt);
    expect(dream?.savedAt).toBeInstanceOf(Date);

    expect(dream?.interpretation).toEqual(input.result.interpretation);

    const conversation = await Conversation.findOne({
      where: {
        dreamId: result.id,
      },
    });

    expect(conversation).not.toBeNull();

    if (!conversation) {
      throw new Error('Expected conversation to exist.');
    }

    const messages = await Message.findAll({
      where: {
        conversationId: conversation.id,
      },
      order: [['createdAt', 'ASC']],
    });

    expect(
      messages.map((message) => ({
        role: message.role,
        content: message.content,
      })),
    ).toEqual(input.history);
  });

  it('should persist a dream without creating a conversation', async () => {
    const result = await saveDream(ownerId, {
      ...input,
      history: [],
    });

    expect(await Dream.findByPk(result.id)).not.toBeNull();

    expect(
      await Conversation.count({
        where: {
          dreamId: result.id,
        },
      }),
    ).toBe(0);

    expect(result.history).toEqual([]);
  });

  it('should retrieve a saved dream and its ordered conversation history', async () => {
    const savedDream = await saveDream(ownerId, input);

    const result = await getDream(ownerId, savedDream.id);

    expect(result).toEqual(savedDream);

    expect(
      result.history.map((message) => ({
        role: message.role,
        content: message.content,
      })),
    ).toEqual(input.history);
  });

  it('should list only saved dreams belonging to the authenticated user', async () => {
    const savedDream = await saveDream(ownerId, input);

    await saveDream(anotherUserId, input);

    await Dream.create({
      userId: ownerId,
      title: 'Unsaved dream',
      content: 'This dream has not been saved.',
      source: 'text',
      savedAt: null,
    });

    const result = await listDreams(ownerId, {
      limit: 20,
      offset: 0,
    });

    expect(result.pagination.total).toBe(1);

    expect(result.dreams).toHaveLength(1);

    expect(result.dreams[0]?.id).toBe(savedDream.id);
  });

  it('should paginate saved dreams in descending saved date order', async () => {
    const firstDream = await saveDream(ownerId, input);

    await Dream.update(
      {
        savedAt: new Date('2026-01-01T00:00:00Z'),
      },
      {
        where: {
          id: firstDream.id,
        },
      },
    );

    const secondDream = await saveDream(ownerId, input);

    const firstPage = await listDreams(ownerId, {
      limit: 1,
      offset: 0,
    });

    const secondPage = await listDreams(ownerId, {
      limit: 1,
      offset: 1,
    });

    expect(firstPage.pagination.total).toBe(2);

    expect(secondPage.pagination.total).toBe(2);

    expect(firstPage.dreams[0]?.id).toBe(secondDream.id);

    expect(secondPage.dreams[0]?.id).toBe(firstDream.id);
  });

  it('should prevent users from retrieving dreams belonging to another user', async () => {
    const savedDream = await saveDream(ownerId, input);

    await expect(getDream(anotherUserId, savedDream.id)).rejects.toMatchObject({
      statusCode: 404,
      code: 'DREAM_NOT_FOUND',
    });
  });

  it('should prevent users from deleting dreams belonging to another user', async () => {
    const savedDream = await saveDream(ownerId, input);

    await expect(deleteDream(anotherUserId, savedDream.id)).rejects.toMatchObject({
      statusCode: 404,
      code: 'DREAM_NOT_FOUND',
    });

    expect(await Dream.findByPk(savedDream.id)).not.toBeNull();
  });

  it('should prevent access to dreams that have not been saved', async () => {
    const dream = await Dream.create({
      userId: ownerId,
      title: 'Unsaved dream',
      content: 'This dream has not been saved.',
      source: 'text',
      savedAt: null,
    });

    await expect(getDream(ownerId, dream.id)).rejects.toMatchObject({
      statusCode: 404,
      code: 'DREAM_NOT_FOUND',
    });

    await expect(deleteDream(ownerId, dream.id)).rejects.toMatchObject({
      statusCode: 404,
      code: 'DREAM_NOT_FOUND',
    });

    expect(await Dream.findByPk(dream.id)).not.toBeNull();
  });

  it('should delete a saved dream and its associated conversation and messages', async () => {
    const savedDream = await saveDream(ownerId, input);

    const conversation = await Conversation.findOne({
      where: {
        dreamId: savedDream.id,
      },
    });

    expect(conversation).not.toBeNull();

    if (!conversation) {
      throw new Error('Expected conversation to exist.');
    }

    const conversationId = conversation.id;

    await deleteDream(ownerId, savedDream.id);

    expect(await Dream.findByPk(savedDream.id)).toBeNull();

    expect(await Conversation.findByPk(conversationId)).toBeNull();

    expect(
      await Message.count({
        where: {
          conversationId,
        },
      }),
    ).toBe(0);

    expect(await User.findByPk(ownerId)).not.toBeNull();
  });

  it('should roll back the dream when message persistence fails', async () => {
    await expect(
      saveDream(ownerId, {
        ...input,
        history: [
          {
            role: 'invalid-role' as MessageRole,
            content: 'Invalid message.',
          },
        ],
      }),
    ).rejects.toMatchObject({
      name: 'SequelizeDatabaseError',
    });

    expect(
      await Dream.count({
        where: {
          userId: ownerId,
        },
      }),
    ).toBe(0);
  });
});
