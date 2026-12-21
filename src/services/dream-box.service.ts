import { Op } from 'sequelize';
import { parseStorageEnv } from '../config/env.js';
import { AppError } from '../errors/app-error.js';
import { Conversation, Dream, DreamImage, Message } from '../models/index.js';
import { assertAccountWritable } from './account-lock.service.js';
import { createStorageService } from './storage.service.js';
import type { ListDreamsInput, SaveDreamInput } from '../schemas/dream-box.schemas.js';

type StorageService = Pick<ReturnType<typeof createStorageService>, 'remove'>;

function savedDreamWhere(userId: string) {
  return {
    userId,
    savedAt: {
      [Op.ne]: null,
    },
  };
}

function dreamNotFound(): AppError {
  return new AppError('Dream not found.', 404, 'DREAM_NOT_FOUND');
}

function formatDreamSummary(dream: Dream) {
  return {
    id: dream.id,
    title: dream.title,
    source: dream.source,
    dreamedAt: dream.dreamedAt,
    savedAt: dream.savedAt,
  };
}

function formatDream(dream: Dream, messages: Message[]) {
  return {
    ...formatDreamSummary(dream),
    content: dream.content,
    interpretation: dream.interpretation,
    history: messages.map((message) => ({
      id: message.id,
      role: message.role,
      content: message.content,
    })),
  };
}

export async function saveDream(userId: string, input: SaveDreamInput) {
  const database = Dream.sequelize;

  if (!database) {
    throw new AppError('Database is not initialized.', 500, 'DATABASE_NOT_INITIALIZED');
  }

  return database.transaction(async (transaction) => {
    await assertAccountWritable(userId, transaction);

    const savedAt = new Date();

    const dream = await Dream.create(
      {
        userId,
        title: input.result.title,
        content: input.content,
        source: input.source,
        dreamedAt: input.dreamedAt ?? null,
        interpretation: {
          summary: input.result.interpretation.summary,
          emotions: input.result.interpretation.emotions,
          followUpQuestion: input.result.interpretation.followUpQuestion,
        },
        savedAt,
      },
      { transaction },
    );

    let messages: Message[] = [];

    if (input.history.length > 0) {
      const conversation = await Conversation.create(
        {
          dreamId: dream.id,
        },
        { transaction },
      );

      messages = await Message.bulkCreate(
        input.history.map((message, index) => {
          const timestamp = new Date(savedAt.getTime() + index);

          return {
            conversationId: conversation.id,
            role: message.role,
            content: message.content,
            provider: null,
            model: null,
            createdAt: timestamp,
            updatedAt: timestamp,
          };
        }),
        { transaction },
      );
    }

    return formatDream(dream, messages);
  });
}

export async function listDreams(userId: string, input: ListDreamsInput) {
  const { rows, count } = await Dream.findAndCountAll({
    where: savedDreamWhere(userId),

    attributes: ['id', 'title', 'source', 'dreamedAt', 'savedAt'],

    order: [
      ['savedAt', 'DESC'],
      ['id', 'DESC'],
    ],

    limit: input.limit,
    offset: input.offset,
  });

  return {
    dreams: rows.map(formatDreamSummary),
    pagination: {
      total: count,
      limit: input.limit,
      offset: input.offset,
    },
  };
}

export async function getDream(userId: string, dreamId: string) {
  const dream = await Dream.findOne({
    where: {
      ...savedDreamWhere(userId),
      id: dreamId,
    },
  });

  if (!dream) {
    throw dreamNotFound();
  }

  const conversations = await Conversation.findAll({
    where: {
      dreamId: dream.id,
    },
    attributes: ['id'],
  });

  const messages =
    conversations.length > 0
      ? await Message.findAll({
          where: {
            conversationId: {
              [Op.in]: conversations.map((conversation) => conversation.id),
            },
          },
          order: [
            ['createdAt', 'ASC'],
            ['id', 'ASC'],
          ],
        })
      : [];

  return formatDream(dream, messages);
}

export async function deleteDream(
  userId: string,
  dreamId: string,
  storageService?: StorageService,
): Promise<void> {
  const database = Dream.sequelize;

  if (!database) {
    throw new AppError('Database is not initialized.', 500, 'DATABASE_NOT_INITIALIZED');
  }

  await database.transaction(async (transaction) => {
    await assertAccountWritable(userId, transaction);

    const where = {
      ...savedDreamWhere(userId),
      id: dreamId,
    };

    const dream = await Dream.findOne({
      where,
      transaction,
      lock: transaction.LOCK.UPDATE,
    });

    if (!dream) {
      throw dreamNotFound();
    }

    const images = await DreamImage.findAll({
      where: {
        dreamId: dream.id,
      },
      attributes: ['storageKey'],
      transaction,
    });

    if (images.length > 0) {
      const storage = storageService ?? createStorageService(parseStorageEnv(process.env));

      await storage.remove(images.map((image) => image.storageKey));
    }

    await Dream.destroy({
      where,
      transaction,
    });
  });
}
