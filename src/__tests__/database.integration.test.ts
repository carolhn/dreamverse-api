import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { Op, QueryTypes } from 'sequelize';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDatabase } from '../config/database.js';
import { parseAiEnv } from '../config/env.js';
import { AppError } from '../errors/app-error.js';
import { createMigrator } from '../migrations/migrator.js';
import { Conversation } from '../models/conversation.model.js';
import { DreamImage } from '../models/dream-image.model.js';
import { Dream } from '../models/dream.model.js';
import { AccountDeletion, AiUsageEntry, startModels } from '../models/index.js';
import { Message } from '../models/message.model.js';
import { User } from '../models/user.model.js';
import { createAccountDeletionService } from '../services/account-deletion.service.js';
import { createAiUsageStore } from '../services/ai-usage-store.service.js';
import { createAiUsageService } from '../services/ai-usage.service.js';
import { deleteDream, saveDream } from '../services/dream-box.service.js';
import { createDreamImageService } from '../services/dream-image.service.js';
import { createImageDraftService } from '../services/image-draft.service.js';
import type { SaveDreamInput } from '../schemas/dream-box.schemas.js';
import type { createStorageService } from '../services/storage.service.js';
import type { AiImageResponse, AiMessage } from '../types/ai.types.js';
import type { Transaction } from 'sequelize';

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
      storageKey: `${user.id}/${dream.id}/${randomUUID()}.jpg`,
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

describe('Dream Image integration', () => {
  let ownerId: string;
  let anotherUserId: string;
  let dreamId: string;

  const files = new Map<string, Buffer>();

  let storageDeletionFailure: boolean;

  const image: AiImageResponse = {
    provider: 'cloudflare',
    model: '@cf/black-forest-labs/flux-1-schnell',
    buffer: Buffer.from([0xff, 0xd8, 0xff, 0xd9]),
    mimeType: 'image/jpeg',
  };

  const input: SaveDreamInput = {
    content: 'I dreamed that I was falling from a mountain.',
    source: 'text',
    dreamedAt: '2026-12-18',
    result: {
      title: 'Falling and protection',
      interpretation: {
        summary: 'Falling may symbolize vulnerability.',
        emotions: ['Fear', 'Relief'],
        followUpQuestion: 'Who helped you during the dream?',
      },
    },
    history: [],
  };

  const storageService: Pick<
    ReturnType<typeof createStorageService>,
    'upload' | 'download' | 'remove'
  > = {
    upload(storageKey, file) {
      if (files.has(storageKey)) {
        return Promise.reject(
          new AppError('Unable to store the dream image.', 503, 'IMAGE_UPLOAD_FAILED'),
        );
      }

      files.set(storageKey, Buffer.from(file.buffer));

      return Promise.resolve();
    },

    download(storageKey) {
      const buffer = files.get(storageKey);

      if (!buffer) {
        return Promise.reject(
          new AppError('Unable to retrieve the dream image.', 503, 'IMAGE_DOWNLOAD_FAILED'),
        );
      }

      return Promise.resolve(Buffer.from(buffer));
    },

    remove(storageKeys) {
      if (storageDeletionFailure) {
        return Promise.reject(
          new AppError('Unable to delete dream images.', 503, 'IMAGE_DELETE_FAILED'),
        );
      }

      for (const storageKey of storageKeys) {
        files.delete(storageKey);
      }

      return Promise.resolve();
    },
  };

  let draftService: ReturnType<typeof createImageDraftService>;

  let dreamImageService: ReturnType<typeof createDreamImageService>;

  beforeEach(async () => {
    files.clear();

    storageDeletionFailure = false;

    ownerId = randomUUID();
    anotherUserId = randomUUID();

    draftService = createImageDraftService();

    dreamImageService = createDreamImageService(storageService, draftService);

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

    const dream = await saveDream(ownerId, input);

    dreamId = dream.id;
  });

  afterEach(async () => {
    try {
      await User.destroy({
        where: {
          id: {
            [Op.in]: [ownerId, anotherUserId],
          },
        },
      });
    } finally {
      files.clear();
    }
  });

  async function saveImage() {
    const draft = draftService.store(ownerId, image);

    return dreamImageService.saveImage(ownerId, dreamId, draft.id);
  }

  it('should persist image metadata and store the image file', async () => {
    const savedImage = await saveImage();

    const record = await DreamImage.findByPk(savedImage.id);

    expect(record).not.toBeNull();

    if (!record) {
      throw new Error('Expected dream image to exist.');
    }

    expect(record.dreamId).toBe(dreamId);
    expect(record.messageId).toBeNull();
    expect(record.mimeType).toBe(image.mimeType);
    expect(record.provider).toBe(image.provider);
    expect(record.model).toBe(image.model);

    expect(record.storageKey).toMatch(new RegExp(`^${ownerId}/${dreamId}/`));

    expect(files.get(record.storageKey)).toEqual(image.buffer);

    expect(files.size).toBe(1);

    expect(savedImage).not.toHaveProperty('storageKey');

    expect(() => draftService.get(ownerId, savedImage.id)).toThrow(
      'Temporary image not found or expired.',
    );
  });

  it('should retrieve a saved image and its original binary content', async () => {
    const savedImage = await saveImage();

    const result = await dreamImageService.getImage(ownerId, dreamId, savedImage.id);

    expect(result).toEqual({
      buffer: image.buffer,
      mimeType: image.mimeType,
    });
  });

  it('should prevent duplicate image persistence', async () => {
    const draft = draftService.store(ownerId, image);

    const firstImage = await dreamImageService.saveImage(ownerId, dreamId, draft.id);

    const secondImage = await dreamImageService.saveImage(ownerId, dreamId, draft.id);

    expect(secondImage).toEqual(firstImage);

    expect(
      await DreamImage.count({
        where: {
          dreamId,
        },
      }),
    ).toBe(1);

    expect(files.size).toBe(1);
  });

  it('should list only images associated with the requested dream', async () => {
    const firstImage = await saveImage();
    const secondImage = await saveImage();

    const anotherDream = await saveDream(ownerId, input);

    const anotherDraft = draftService.store(ownerId, image);

    const anotherImage = await dreamImageService.saveImage(
      ownerId,
      anotherDream.id,
      anotherDraft.id,
    );

    const result = await dreamImageService.listImages(ownerId, dreamId);

    expect(result).toHaveLength(2);

    expect(result.map((item) => item.id)).toEqual(
      expect.arrayContaining([firstImage.id, secondImage.id]),
    );

    expect(result.map((item) => item.id)).not.toContain(anotherImage.id);
  });

  it('should prevent users from accessing images belonging to another user', async () => {
    const savedImage = await saveImage();

    const anotherDraft = draftService.store(anotherUserId, image);

    await expect(
      dreamImageService.saveImage(anotherUserId, dreamId, anotherDraft.id),
    ).rejects.toMatchObject({
      statusCode: 404,
      code: 'DREAM_NOT_FOUND',
    });

    await expect(dreamImageService.listImages(anotherUserId, dreamId)).rejects.toMatchObject({
      statusCode: 404,
      code: 'DREAM_NOT_FOUND',
    });

    await expect(
      dreamImageService.getImage(anotherUserId, dreamId, savedImage.id),
    ).rejects.toMatchObject({
      statusCode: 404,
      code: 'DREAM_NOT_FOUND',
    });

    await expect(
      dreamImageService.deleteImage(anotherUserId, dreamId, savedImage.id),
    ).rejects.toMatchObject({
      statusCode: 404,
      code: 'DREAM_NOT_FOUND',
    });

    expect(await DreamImage.findByPk(savedImage.id)).not.toBeNull();

    expect(files.size).toBe(1);
  });

  it('should reject drafts belonging to another user', async () => {
    const draft = draftService.store(anotherUserId, image);

    await expect(dreamImageService.saveImage(ownerId, dreamId, draft.id)).rejects.toMatchObject({
      statusCode: 404,
      code: 'IMAGE_DRAFT_NOT_FOUND',
    });

    expect(
      await DreamImage.count({
        where: {
          dreamId,
        },
      }),
    ).toBe(0);

    expect(files.size).toBe(0);
  });

  it('should prevent image persistence for unsaved dreams', async () => {
    const dream = await Dream.create({
      userId: ownerId,
      title: 'Unsaved dream',
      content: 'This dream has not been saved.',
      source: 'text',
      savedAt: null,
    });

    const draft = draftService.store(ownerId, image);

    await expect(dreamImageService.saveImage(ownerId, dream.id, draft.id)).rejects.toMatchObject({
      statusCode: 404,
      code: 'DREAM_NOT_FOUND',
    });

    expect(files.size).toBe(0);
  });

  it('should delete an image without deleting its associated dream', async () => {
    const savedImage = await saveImage();

    await dreamImageService.deleteImage(ownerId, dreamId, savedImage.id);

    expect(await DreamImage.findByPk(savedImage.id)).toBeNull();

    expect(await Dream.findByPk(dreamId)).not.toBeNull();

    expect(files.size).toBe(0);

    await expect(dreamImageService.getImage(ownerId, dreamId, savedImage.id)).rejects.toMatchObject(
      {
        statusCode: 404,
        code: 'DREAM_IMAGE_NOT_FOUND',
      },
    );
  });

  it('should delete all associated images when deleting a dream', async () => {
    const firstImage = await saveImage();
    const secondImage = await saveImage();

    expect(files.size).toBe(2);

    await deleteDream(ownerId, dreamId, storageService);

    expect(await Dream.findByPk(dreamId)).toBeNull();

    expect(await DreamImage.findByPk(firstImage.id)).toBeNull();

    expect(await DreamImage.findByPk(secondImage.id)).toBeNull();

    expect(files.size).toBe(0);

    expect(await User.findByPk(ownerId)).not.toBeNull();
  });

  it('should preserve image metadata when storage deletion fails', async () => {
    const savedImage = await saveImage();

    storageDeletionFailure = true;

    await expect(
      dreamImageService.deleteImage(ownerId, dreamId, savedImage.id),
    ).rejects.toMatchObject({
      statusCode: 503,
      code: 'IMAGE_DELETE_FAILED',
    });

    expect(await DreamImage.findByPk(savedImage.id)).not.toBeNull();

    expect(files.size).toBe(1);
  });

  it('should preserve a dream when its associated images cannot be deleted', async () => {
    const savedImage = await saveImage();

    storageDeletionFailure = true;

    await expect(deleteDream(ownerId, dreamId, storageService)).rejects.toMatchObject({
      statusCode: 503,
      code: 'IMAGE_DELETE_FAILED',
    });

    expect(await Dream.findByPk(dreamId)).not.toBeNull();

    expect(await DreamImage.findByPk(savedImage.id)).not.toBeNull();

    expect(files.size).toBe(1);
  });

  it('should remove an uploaded image when database persistence fails', async () => {
    const anotherDream = await saveDream(ownerId, input);

    const draft = draftService.store(ownerId, image);

    const existingStorageKey = `${ownerId}/${anotherDream.id}/existing.jpg`;

    await storageService.upload(existingStorageKey, image);

    await DreamImage.create({
      id: draft.id,
      dreamId: anotherDream.id,
      messageId: null,
      storageKey: existingStorageKey,
      mimeType: image.mimeType,
      provider: image.provider,
      model: image.model,
    });

    await expect(dreamImageService.saveImage(ownerId, dreamId, draft.id)).rejects.toMatchObject({
      name: 'SequelizeUniqueConstraintError',
    });

    expect(
      await DreamImage.count({
        where: {
          dreamId,
        },
      }),
    ).toBe(0);

    const existingImage = await DreamImage.findByPk(draft.id);

    expect(existingImage?.dreamId).toBe(anotherDream.id);

    expect(files.size).toBe(1);

    expect(files.get(existingStorageKey)).toEqual(image.buffer);

    expect(draftService.get(ownerId, draft.id)).toEqual(draft);
  });
});

describe('AI Usage integration', () => {
  const env = parseAiEnv({
    GROQ_API_KEY: 'test-groq-key',
    CLOUDFLARE_ACCOUNT_ID: 'test-account-id',
    CLOUDFLARE_API_TOKEN: 'test-cloudflare-token',
    AI_USAGE_LIMIT_PERCENTAGE: '100',
    AI_MAX_OUTPUT_TOKENS: '100',
    GROQ_REQUESTS_PER_MINUTE: '3',
    CLOUDFLARE_NEURONS_PER_DAY: '100',
    CLOUDFLARE_IMAGE_NEURONS_PER_REQUEST: '100',
  });

  const messages: AiMessage[] = [
    {
      role: 'user',
      content: 'I dreamed that I was flying.',
    },
  ];

  const store = createAiUsageStore(database);

  beforeEach(async () => {
    await AiUsageEntry.destroy({
      where: {},
    });
  });

  afterEach(async () => {
    await AiUsageEntry.destroy({
      where: {},
    });
  });

  it('should persist usage reservations in PostgreSQL', async () => {
    const reservationId = await store.reserve('groq_text', () => 200);

    expect(reservationId).not.toBeNull();

    const entry = await AiUsageEntry.findOne({
      where: {
        scope: 'groq_text',
      },
    });

    expect(entry?.id).toBe(reservationId);
    expect(entry?.scope).toBe('groq_text');
    expect(entry?.units).toBe(200);
    expect(entry?.reservedAt).toBeInstanceOf(Date);
  });

  it('should preserve usage across service instances', async () => {
    const firstService = createAiUsageService(env, createAiUsageStore(database));

    const secondService = createAiUsageService(env, createAiUsageStore(database));

    expect(await firstService.reserveImage()).toBe(true);

    expect(await secondService.reserveImage()).toBe(false);

    expect(
      await AiUsageEntry.count({
        where: {
          scope: 'cloudflare',
        },
      }),
    ).toBe(1);
  });

  it('should prevent concurrent requests from exceeding the usage limit', async () => {
    const firstService = createAiUsageService(env, createAiUsageStore(database));

    const secondService = createAiUsageService(env, createAiUsageStore(database));

    const reservations = await Promise.all(
      Array.from({ length: 10 }, (_, index) => {
        const service = index % 2 === 0 ? firstService : secondService;

        return service.reserve('groq', messages);
      }),
    );

    const accepted = reservations.filter((reservation) => reservation !== null);

    const rejected = reservations.filter((reservation) => reservation === null);

    expect(accepted).toHaveLength(3);
    expect(rejected).toHaveLength(7);

    expect(
      await AiUsageEntry.count({
        where: {
          scope: 'groq_text',
        },
      }),
    ).toBe(3);
  });

  it('should persist actual consumption after settlement', async () => {
    const service = createAiUsageService(env, store);

    const reservation = await service.reserve('groq', messages);

    expect(reservation).not.toBeNull();

    await reservation?.settle({
      inputTokens: 20,
      outputTokens: 30,
      totalTokens: 50,
    });

    const entry = await AiUsageEntry.findOne({
      where: {
        scope: 'groq_text',
      },
    });

    expect(entry?.units).toBe(50);
  });

  it('should share Cloudflare usage between text and image generation', async () => {
    const service = createAiUsageService(env, store);

    expect(await service.reserveImage()).toBe(true);

    expect(await service.reserve('cloudflare', messages)).toBeNull();

    expect(
      await AiUsageEntry.count({
        where: {
          scope: 'cloudflare',
        },
      }),
    ).toBe(1);
  });

  it('should manage Groq text and transcription usage independently', async () => {
    const service = createAiUsageService(env, store);

    for (let index = 0; index < 3; index++) {
      expect(await service.reserve('groq', messages)).not.toBeNull();
    }

    expect(await service.reserve('groq', messages)).toBeNull();

    expect(await service.reserveTranscription(30)).toBe(true);

    const transcription = await AiUsageEntry.findOne({
      where: {
        scope: 'groq_transcription',
      },
    });

    expect(transcription?.units).toBe(30);
  });

  it('should remove expired usage entries', async () => {
    const expiredEntry = await AiUsageEntry.create({
      scope: 'groq_text',
      units: 100,
      reservedAt: new Date(Date.now() - 2 * 86_400_000),
    });

    await store.reserve('groq_text', () => 200);

    expect(await AiUsageEntry.findByPk(expiredEntry.id)).toBeNull();

    expect(
      await AiUsageEntry.count({
        where: {
          scope: 'groq_text',
        },
      }),
    ).toBe(1);
  });

  it('should roll back database changes when reservation processing fails', async () => {
    const expiredEntry = await AiUsageEntry.create({
      scope: 'groq_text',
      units: 100,
      reservedAt: new Date(Date.now() - 2 * 86_400_000),
    });

    await expect(
      store.reserve('groq_text', () => {
        throw new Error('Simulated reservation failure');
      }),
    ).rejects.toMatchObject({
      statusCode: 503,
      code: 'AI_USAGE_UNAVAILABLE',
    });

    expect(await AiUsageEntry.findByPk(expiredEntry.id)).not.toBeNull();

    expect(
      await AiUsageEntry.count({
        where: {
          scope: 'groq_text',
        },
      }),
    ).toBe(1);
  });
});

describe('Account Deletion integration', () => {
  let owner: Awaited<ReturnType<typeof createDreamGraph>>;
  let anotherUser: Awaited<ReturnType<typeof createDreamGraph>>;

  let userIds: string[] = [];

  const files = new Set<string>();

  const image: AiImageResponse = {
    provider: 'cloudflare',
    model: 'test-image-model',
    buffer: Buffer.from([0xff, 0xd8, 0xff, 0xd9]),
    mimeType: 'image/jpeg',
  };

  const storageService = {
    remove: vi.fn<(storageKeys: string[]) => Promise<void>>(),
    listUserImageKeys: vi.fn<(userId: string) => Promise<string[]>>(),
  };
  const authAdmin = {
    deleteUser: vi.fn(),
  };

  let draftService: ReturnType<typeof createImageDraftService>;

  beforeEach(async () => {
    vi.resetAllMocks();

    files.clear();

    userIds = [];

    draftService = createImageDraftService();

    const graphs = await database.transaction(async (transaction) => ({
      owner: await createDreamGraph(transaction),
      anotherUser: await createDreamGraph(transaction),
    }));

    owner = graphs.owner;
    anotherUser = graphs.anotherUser;

    userIds = [owner.user.id, anotherUser.user.id];

    files.add(owner.image.storageKey);

    files.add(anotherUser.image.storageKey);

    storageService.remove.mockImplementation((storageKeys) => {
      for (const storageKey of storageKeys) {
        files.delete(storageKey);
      }

      return Promise.resolve();
    });

    storageService.listUserImageKeys.mockImplementation((userId) =>
      Promise.resolve([...files].filter((storageKey) => storageKey.startsWith(`${userId}/`))),
    );

    authAdmin.deleteUser.mockResolvedValue({
      error: null,
    });
  });

  afterEach(async () => {
    try {
      if (userIds.length > 0) {
        await User.destroy({
          where: {
            id: {
              [Op.in]: userIds,
            },
          },
        });

        await AccountDeletion.destroy({
          where: {
            userId: {
              [Op.in]: userIds,
            },
          },
        });
      }
    } finally {
      files.clear();
    }
  });

  function createService() {
    return createAccountDeletionService(storageService, draftService, authAdmin);
  }
  it('should remove orphan images without affecting another user files', async () => {
    const orphanKey = `${owner.user.id}/${owner.dream.id}/orphan.jpg`;

    const anotherOrphanKey = `${anotherUser.user.id}/${anotherUser.dream.id}/orphan.jpg`;

    files.add(orphanKey);
    files.add(anotherOrphanKey);

    const service = createService();

    await service.deleteAccount(owner.user.id);

    expect(files.has(orphanKey)).toBe(false);
    expect(files.has(owner.image.storageKey)).toBe(false);
    expect(files.has(anotherOrphanKey)).toBe(true);
    expect(files.has(anotherUser.image.storageKey)).toBe(true);
    expect(await User.findByPk(anotherUser.user.id)).not.toBeNull();
    const deletion = await AccountDeletion.findByPk(owner.user.id);
    expect(deletion?.completedAt).toBeInstanceOf(Date);
  });

  it('should delete the account and all associated records', async () => {
    const service = createService();

    const draft = draftService.store(owner.user.id, image);

    const anotherDraft = draftService.store(anotherUser.user.id, image);

    await service.deleteAccount(owner.user.id);

    expect(await User.findByPk(owner.user.id)).toBeNull();
    expect(await Dream.findByPk(owner.dream.id)).toBeNull();
    expect(await Conversation.findByPk(owner.conversation.id)).toBeNull();
    expect(await Message.findByPk(owner.message.id)).toBeNull();
    expect(await DreamImage.findByPk(owner.image.id)).toBeNull();
    expect(files.has(owner.image.storageKey)).toBe(false);
    expect(() => draftService.get(owner.user.id, draft.id)).toThrow(
      'Temporary image not found or expired.',
    );

    const deletion = await AccountDeletion.findByPk(owner.user.id);

    expect(deletion?.completedAt).toBeInstanceOf(Date);
    expect(authAdmin.deleteUser).toHaveBeenCalledExactlyOnceWith(owner.user.id, false);
    expect(await User.findByPk(anotherUser.user.id)).not.toBeNull();
    expect(await Dream.findByPk(anotherUser.dream.id)).not.toBeNull();
    expect(await Conversation.findByPk(anotherUser.conversation.id)).not.toBeNull();
    expect(await Message.findByPk(anotherUser.message.id)).not.toBeNull();
    expect(await DreamImage.findByPk(anotherUser.image.id)).not.toBeNull();
    expect(files.has(anotherUser.image.storageKey)).toBe(true);
    expect(draftService.get(anotherUser.user.id, anotherDraft.id)).toEqual(anotherDraft);
  });

  it('should preserve account data and allow retry when storage deletion fails', async () => {
    const service = createService();

    storageService.remove.mockRejectedValueOnce(
      new AppError('Unable to delete dream images.', 503, 'IMAGE_DELETE_FAILED'),
    );

    await expect(service.deleteAccount(owner.user.id)).rejects.toMatchObject({
      statusCode: 503,
      code: 'ACCOUNT_DELETION_FAILED',
    });

    expect(await User.findByPk(owner.user.id)).not.toBeNull();
    expect(await Dream.findByPk(owner.dream.id)).not.toBeNull();
    expect(await DreamImage.findByPk(owner.image.id)).not.toBeNull();
    expect(files.has(owner.image.storageKey)).toBe(true);
    expect(authAdmin.deleteUser).not.toHaveBeenCalled();

    const pendingDeletion = await AccountDeletion.findByPk(owner.user.id);

    expect(pendingDeletion).not.toBeNull();
    expect(pendingDeletion?.completedAt).toBeNull();
    await expect(service.deleteAccount(owner.user.id)).resolves.toBeUndefined();
    expect(await User.findByPk(owner.user.id)).toBeNull();
    expect(files.has(owner.image.storageKey)).toBe(false);

    const completedDeletion = await AccountDeletion.findByPk(owner.user.id);

    expect(completedDeletion?.completedAt).toBeInstanceOf(Date);
  });

  it('should resume pending deletion when authentication account removal fails', async () => {
    const service = createService();

    authAdmin.deleteUser.mockResolvedValueOnce({
      error: {
        code: 'unexpected_failure',
      },
    });

    await expect(service.deleteAccount(owner.user.id)).rejects.toMatchObject({
      statusCode: 503,
      code: 'ACCOUNT_DELETION_FAILED',
    });

    expect(await User.findByPk(owner.user.id)).toBeNull();
    expect(await Dream.findByPk(owner.dream.id)).toBeNull();
    expect(await DreamImage.findByPk(owner.image.id)).toBeNull();
    expect(files.has(owner.image.storageKey)).toBe(false);

    const pendingDeletion = await AccountDeletion.findByPk(owner.user.id);

    expect(pendingDeletion).not.toBeNull();
    expect(pendingDeletion?.completedAt).toBeNull();
    await expect(service.deleteAccount(owner.user.id)).resolves.toBeUndefined();

    const completedDeletion = await AccountDeletion.findByPk(owner.user.id);

    expect(completedDeletion?.completedAt).toBeInstanceOf(Date);
    expect(authAdmin.deleteUser).toHaveBeenCalledTimes(2);
    expect(storageService.remove).toHaveBeenCalledOnce();
  });

  it('should not repeat external operations when deletion is already completed', async () => {
    const service = createService();

    await service.deleteAccount(owner.user.id);

    const firstDeletion = await AccountDeletion.findByPk(owner.user.id);

    await expect(service.deleteAccount(owner.user.id)).resolves.toBeUndefined();

    const secondDeletion = await AccountDeletion.findByPk(owner.user.id);

    expect(firstDeletion?.completedAt).toBeInstanceOf(Date);
    expect(secondDeletion?.completedAt).toEqual(firstDeletion?.completedAt);
    expect(authAdmin.deleteUser).toHaveBeenCalledOnce();
    expect(storageService.remove).toHaveBeenCalledOnce();
  });
});
