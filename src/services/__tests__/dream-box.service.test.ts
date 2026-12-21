import { Op } from 'sequelize';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { assertAccountWritable } from '../account-lock.service.js';
import { deleteDream, getDream, listDreams, saveDream } from '../dream-box.service.js';
import type { SaveDreamInput } from '../../schemas/dream-box.schemas.js';

const mocks = vi.hoisted(() => {
  const database = {
    transaction: vi.fn(),
  };

  return {
    database,

    dream: {
      sequelize: database as typeof database | undefined,
      create: vi.fn(),
      findAndCountAll: vi.fn(),
      findOne: vi.fn(),
      destroy: vi.fn(),
    },

    conversation: {
      create: vi.fn(),
      findAll: vi.fn(),
    },

    message: {
      bulkCreate: vi.fn(),
      findAll: vi.fn(),
    },

    image: {
      findAll: vi.fn(),
    },
  };
});

vi.mock('../../models/index.js', () => ({
  Dream: mocks.dream,
  Conversation: mocks.conversation,
  Message: mocks.message,
  DreamImage: mocks.image,
}));

vi.mock('../account-lock.service.js', () => ({
  assertAccountWritable: vi.fn(),
}));

describe('Dream Box Service', () => {
  const userId = '550e8400-e29b-41d4-a716-446655440001';
  const dreamId = '550e8400-e29b-41d4-a716-446655440002';
  const conversationId = '550e8400-e29b-41d4-a716-446655440003';
  const storageService = {
    remove: vi.fn<(storageKeys: string[]) => Promise<void>>(),
  };
  const savedAt = new Date('2026-12-18T12:00:00.000Z');

  const transaction = {
    id: 'test-transaction',
    LOCK: {
      UPDATE: 'UPDATE',
    },
  };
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
        content: 'This may reflect a feeling of vulnerability.',
      },
    ],
  };

  const storedDream = {
    id: dreamId,
    userId,
    title: input.result.title,
    content: input.content,
    source: input.source,
    dreamedAt: input.dreamedAt,
    interpretation: input.result.interpretation,
    savedAt,
  };

  const storedMessages = [
    {
      id: 'message-1',
      role: 'user',
      content: 'I felt scared.',
    },
    {
      id: 'message-2',
      role: 'assistant',
      content: 'This may reflect a feeling of vulnerability.',
    },
  ];

  const dreamSummary = {
    id: dreamId,
    title: input.result.title,
    source: input.source,
    dreamedAt: input.dreamedAt,
    savedAt,
  };

  const ownershipFilter = {
    userId,
    savedAt: {
      [Op.ne]: null,
    },
  };

  beforeEach(() => {
    vi.resetAllMocks();

    vi.mocked(assertAccountWritable).mockResolvedValue(undefined);

    vi.useFakeTimers();
    vi.setSystemTime(savedAt);

    mocks.dream.sequelize = mocks.database;

    mocks.database.transaction.mockImplementation(
      async (callback: (value: typeof transaction) => Promise<unknown>) => callback(transaction),
    );

    mocks.dream.create.mockResolvedValue(storedDream);

    mocks.conversation.create.mockResolvedValue({
      id: conversationId,
    });

    mocks.message.bulkCreate.mockResolvedValue(storedMessages);

    mocks.dream.findAndCountAll.mockResolvedValue({
      rows: [storedDream],
      count: 1,
    });

    mocks.dream.findOne.mockResolvedValue(storedDream);

    mocks.conversation.findAll.mockResolvedValue([
      {
        id: conversationId,
      },
    ]);

    mocks.message.findAll.mockResolvedValue(storedMessages);

    mocks.dream.destroy.mockResolvedValue(1);

    mocks.image.findAll.mockResolvedValue([]);

    storageService.remove.mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('saveDream', () => {
    it('should save a dream with its interpretation and conversation', async () => {
      const result = await saveDream(userId, input);

      expect(result).toEqual({
        ...dreamSummary,
        content: input.content,
        interpretation: input.result.interpretation,
        history: storedMessages,
      });
    });

    it('should create the dream with the authenticated user ID', async () => {
      await saveDream(userId, input);

      expect(mocks.dream.create).toHaveBeenCalledWith(
        {
          userId,
          title: input.result.title,
          content: input.content,
          source: input.source,
          dreamedAt: input.dreamedAt,
          interpretation: input.result.interpretation,
          savedAt,
        },
        { transaction },
      );
    });

    it('should save the conversation associated with the dream', async () => {
      await saveDream(userId, input);

      expect(mocks.conversation.create).toHaveBeenCalledWith(
        {
          dreamId,
        },
        { transaction },
      );
    });

    it('should save messages in their original order', async () => {
      await saveDream(userId, input);

      expect(mocks.message.bulkCreate).toHaveBeenCalledWith(
        [
          {
            conversationId,
            role: 'user',
            content: 'I felt scared.',
            provider: null,
            model: null,
            createdAt: savedAt,
            updatedAt: savedAt,
          },
          {
            conversationId,
            role: 'assistant',
            content: 'This may reflect a feeling of vulnerability.',
            provider: null,
            model: null,
            createdAt: new Date(savedAt.getTime() + 1),
            updatedAt: new Date(savedAt.getTime() + 1),
          },
        ],
        { transaction },
      );
    });

    it('should use a single transaction for all persistence operations', async () => {
      await saveDream(userId, input);

      expect(mocks.database.transaction).toHaveBeenCalledTimes(1);

      expect(mocks.dream.create).toHaveBeenCalledWith(expect.any(Object), { transaction });

      expect(mocks.conversation.create).toHaveBeenCalledWith(expect.any(Object), { transaction });

      expect(mocks.message.bulkCreate).toHaveBeenCalledWith(expect.any(Array), { transaction });
    });

    it('should save a dream without conversation history', async () => {
      const result = await saveDream(userId, {
        ...input,
        history: [],
      });

      expect(result.history).toEqual([]);

      expect(mocks.dream.create).toHaveBeenCalledTimes(1);

      expect(mocks.conversation.create).not.toHaveBeenCalled();

      expect(mocks.message.bulkCreate).not.toHaveBeenCalled();
    });

    it('should save a dream without a dream date', async () => {
      mocks.dream.create.mockResolvedValue({
        ...storedDream,
        dreamedAt: null,
      });

      const result = await saveDream(userId, {
        ...input,
        dreamedAt: undefined,
        history: [],
      });

      expect(mocks.dream.create).toHaveBeenCalledWith(
        expect.objectContaining({
          dreamedAt: null,
        }),
        { transaction },
      );

      expect(result.dreamedAt).toBeNull();
    });

    it('should reject saving when the database is not initialized', async () => {
      mocks.dream.sequelize = undefined;

      await expect(saveDream(userId, input)).rejects.toMatchObject({
        statusCode: 500,
        code: 'DATABASE_NOT_INITIALIZED',
      });

      expect(mocks.database.transaction).not.toHaveBeenCalled();
    });

    it('should propagate errors when dream creation fails', async () => {
      const error = new Error('Dream creation failed.');

      mocks.dream.create.mockRejectedValue(error);

      await expect(saveDream(userId, input)).rejects.toThrow(error);

      expect(mocks.conversation.create).not.toHaveBeenCalled();

      expect(mocks.message.bulkCreate).not.toHaveBeenCalled();
    });

    it('should propagate errors when conversation creation fails', async () => {
      const error = new Error('Conversation creation failed.');

      mocks.conversation.create.mockRejectedValue(error);

      await expect(saveDream(userId, input)).rejects.toThrow(error);

      expect(mocks.message.bulkCreate).not.toHaveBeenCalled();
    });

    it('should propagate errors when message creation fails', async () => {
      const error = new Error('Message creation failed.');

      mocks.message.bulkCreate.mockRejectedValue(error);

      await expect(saveDream(userId, input)).rejects.toThrow(error);
    });
  });

  describe('listDreams', () => {
    it('should list saved dreams belonging to the authenticated user', async () => {
      const result = await listDreams(userId, {
        limit: 20,
        offset: 0,
      });

      expect(result).toEqual({
        dreams: [dreamSummary],
        pagination: {
          total: 1,
          limit: 20,
          offset: 0,
        },
      });

      expect(mocks.dream.findAndCountAll).toHaveBeenCalledWith(
        expect.objectContaining({
          where: ownershipFilter,
        }),
      );
    });

    it('should apply pagination and order dreams by most recently saved', async () => {
      await listDreams(userId, {
        limit: 10,
        offset: 20,
      });

      expect(mocks.dream.findAndCountAll).toHaveBeenCalledWith({
        where: ownershipFilter,
        attributes: ['id', 'title', 'source', 'dreamedAt', 'savedAt'],
        order: [
          ['savedAt', 'DESC'],
          ['id', 'DESC'],
        ],
        limit: 10,
        offset: 20,
      });
    });

    it('should return an empty list when the user has no saved dreams', async () => {
      mocks.dream.findAndCountAll.mockResolvedValue({
        rows: [],
        count: 0,
      });

      const result = await listDreams(userId, {
        limit: 20,
        offset: 0,
      });

      expect(result).toEqual({
        dreams: [],
        pagination: {
          total: 0,
          limit: 20,
          offset: 0,
        },
      });
    });
  });

  describe('getDream', () => {
    it('should retrieve a saved dream with its conversation history', async () => {
      const result = await getDream(userId, dreamId);

      expect(result).toEqual({
        ...dreamSummary,
        content: input.content,
        interpretation: input.result.interpretation,
        history: storedMessages,
      });

      expect(mocks.dream.findOne).toHaveBeenCalledWith({
        where: {
          ...ownershipFilter,
          id: dreamId,
        },
      });

      expect(mocks.conversation.findAll).toHaveBeenCalledWith({
        where: {
          dreamId,
        },
        attributes: ['id'],
      });
    });

    it('should retrieve messages in chronological order', async () => {
      await getDream(userId, dreamId);

      expect(mocks.message.findAll).toHaveBeenCalledWith({
        where: {
          conversationId: {
            [Op.in]: [conversationId],
          },
        },
        order: [
          ['createdAt', 'ASC'],
          ['id', 'ASC'],
        ],
      });
    });

    it('should retrieve a dream without conversation history', async () => {
      mocks.conversation.findAll.mockResolvedValue([]);

      const result = await getDream(userId, dreamId);

      expect(result.history).toEqual([]);

      expect(mocks.message.findAll).not.toHaveBeenCalled();
    });

    it('should return an empty history when a conversation has no messages', async () => {
      mocks.message.findAll.mockResolvedValue([]);

      const result = await getDream(userId, dreamId);

      expect(result.history).toEqual([]);
    });

    it('should reject access when no saved dream matches the user and ID', async () => {
      mocks.dream.findOne.mockResolvedValue(null);

      await expect(getDream(userId, dreamId)).rejects.toMatchObject({
        statusCode: 404,
        code: 'DREAM_NOT_FOUND',
      });

      expect(mocks.dream.findOne).toHaveBeenCalledWith({
        where: {
          ...ownershipFilter,
          id: dreamId,
        },
      });

      expect(mocks.conversation.findAll).not.toHaveBeenCalled();

      expect(mocks.message.findAll).not.toHaveBeenCalled();
    });
  });

  describe('deleteDream', () => {
    it('should delete a saved dream without images', async () => {
      await expect(deleteDream(userId, dreamId, storageService)).resolves.toBeUndefined();

      expect(mocks.dream.findOne).toHaveBeenCalledWith({
        where: {
          ...ownershipFilter,
          id: dreamId,
        },
        transaction,
        lock: transaction.LOCK.UPDATE,
      });

      expect(mocks.image.findAll).toHaveBeenCalledWith({
        where: {
          dreamId,
        },
        attributes: ['storageKey'],
        transaction,
      });

      expect(mocks.dream.destroy).toHaveBeenCalledWith({
        where: {
          ...ownershipFilter,
          id: dreamId,
        },
        transaction,
      });

      expect(storageService.remove).not.toHaveBeenCalled();
    });

    it('should remove associated images before deleting the dream', async () => {
      const storageKeys = [`${userId}/${dreamId}/image-1.jpg`, `${userId}/${dreamId}/image-2.png`];

      mocks.image.findAll.mockResolvedValue(
        storageKeys.map((storageKey) => ({
          storageKey,
        })),
      );

      await deleteDream(userId, dreamId, storageService);

      expect(storageService.remove).toHaveBeenCalledWith(storageKeys);

      expect(mocks.dream.destroy).toHaveBeenCalledTimes(1);

      expect(storageService.remove.mock.invocationCallOrder[0]).toBeLessThan(
        mocks.dream.destroy.mock.invocationCallOrder[0]!,
      );
    });

    it('should not delete the dream when storage removal fails', async () => {
      mocks.image.findAll.mockResolvedValue([
        {
          storageKey: `${userId}/${dreamId}/image.jpg`,
        },
      ]);

      const error = new Error('Storage unavailable.');

      storageService.remove.mockRejectedValueOnce(error);

      await expect(deleteDream(userId, dreamId, storageService)).rejects.toThrow(error);

      expect(mocks.dream.destroy).not.toHaveBeenCalled();
    });

    it('should reject deletion of an inaccessible dream', async () => {
      mocks.dream.findOne.mockResolvedValue(null);

      await expect(deleteDream(userId, dreamId, storageService)).rejects.toMatchObject({
        statusCode: 404,
        code: 'DREAM_NOT_FOUND',
      });

      expect(mocks.image.findAll).not.toHaveBeenCalled();

      expect(storageService.remove).not.toHaveBeenCalled();

      expect(mocks.dream.destroy).not.toHaveBeenCalled();
    });

    it('should reject deletion when the database is not initialized', async () => {
      mocks.dream.sequelize = undefined;

      await expect(deleteDream(userId, dreamId, storageService)).rejects.toMatchObject({
        statusCode: 500,
        code: 'DATABASE_NOT_INITIALIZED',
      });

      expect(mocks.database.transaction).not.toHaveBeenCalled();
    });
  });
});
