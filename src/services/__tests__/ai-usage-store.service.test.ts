import { Op, QueryTypes, Transaction } from 'sequelize';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AiUsageEntry } from '../../models/index.js';
import { createAiUsageStore } from '../ai-usage-store.service.js';
import type { Sequelize } from 'sequelize';

vi.mock('../../models/index.js', () => ({
  AiUsageEntry: {
    findAll: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    destroy: vi.fn(),
  },
}));

describe('AI Usage Store Service', () => {
  const reservedAt = new Date('2026-12-21T12:00:00.000Z');

  const reservationId = 'a2e4115d-aaff-46de-9aa5-08bd9eaa2107';

  const transaction = {} as Transaction;

  const query = vi.fn();

  const executeTransaction = vi.fn(
    (_options: unknown, callback: (transaction: Transaction) => Promise<unknown>) =>
      callback(transaction),
  );

  const database = {
    transaction: executeTransaction,
    query,
  } as unknown as Sequelize;

  const store = createAiUsageStore(database);

  const findAllMock = vi.mocked(AiUsageEntry.findAll);
  const createMock = vi.mocked(AiUsageEntry.create);
  const updateMock = vi.mocked(AiUsageEntry.update);
  const destroyMock = vi.mocked(AiUsageEntry.destroy);

  beforeEach(() => {
    vi.clearAllMocks();

    query.mockReset();

    query.mockResolvedValueOnce([]);
    query.mockResolvedValueOnce([{ reservedAt }]);

    findAllMock.mockResolvedValue([]);

    createMock.mockResolvedValue({
      id: reservationId,
    } as AiUsageEntry);

    destroyMock.mockResolvedValue(0);
  });

  describe('Usage reservations', () => {
    it('should persist a valid usage reservation', async () => {
      const decide = vi.fn().mockReturnValue(200);

      const result = await store.reserve('groq_text', decide);

      expect(result).toBe(reservationId);

      expect(decide).toHaveBeenCalledWith([], reservedAt.getTime());

      expect(createMock).toHaveBeenCalledWith(
        {
          scope: 'groq_text',
          units: 200,
          reservedAt,
        },
        {
          transaction,
        },
      );
    });

    it('should execute reservations inside a database transaction', async () => {
      await store.reserve('groq_text', () => 100);

      expect(executeTransaction).toHaveBeenCalledWith(
        {
          isolationLevel: Transaction.ISOLATION_LEVELS.READ_COMMITTED,
        },
        expect.any(Function),
      );
    });

    it.each([
      ['groq_text', 1],
      ['groq_transcription', 2],
      ['cloudflare', 3],
    ] as const)('should acquire a dedicated lock for %s', async (scope, scopeId) => {
      await store.reserve(scope, () => 100);

      expect(query).toHaveBeenCalledWith('SELECT pg_advisory_xact_lock(:namespace, :scopeId)', {
        replacements: {
          namespace: 42017,
          scopeId,
        },
        type: QueryTypes.SELECT,
        transaction,
      });
    });

    it('should provide existing usage entries to the reservation decision', async () => {
      findAllMock.mockResolvedValue([
        {
          units: 150,
          reservedAt,
        } as AiUsageEntry,
      ]);

      const decide = vi.fn().mockReturnValue(100);

      await store.reserve('groq_text', decide);

      expect(decide).toHaveBeenCalledWith(
        [
          {
            units: 150,
            timestamp: reservedAt.getTime(),
          },
        ],
        reservedAt.getTime(),
      );
    });

    it('should not persist a reservation when the usage limit is exceeded', async () => {
      const result = await store.reserve('groq_text', () => null);

      expect(result).toBeNull();

      expect(createMock).not.toHaveBeenCalled();
    });

    it('should remove expired usage entries', async () => {
      await store.reserve('groq_text', () => 100);

      expect(destroyMock).toHaveBeenCalledWith({
        where: {
          scope: 'groq_text',
          reservedAt: {
            [Op.lt]: new Date('2026-12-21T00:00:00.000Z'),
          },
        },
        transaction,
      });
    });

    it('should preserve the rolling hour across midnight', async () => {
      query.mockReset();

      query.mockResolvedValueOnce([]);

      query.mockResolvedValueOnce([
        {
          reservedAt: new Date('2026-12-21T00:15:00.000Z'),
        },
      ]);

      await store.reserve('groq_transcription', () => 30);

      expect(destroyMock).toHaveBeenCalledWith({
        where: {
          scope: 'groq_transcription',
          reservedAt: {
            [Op.lt]: new Date('2026-12-20T23:15:00.000Z'),
          },
        },
        transaction,
      });
    });
  });

  describe('Usage settlement', () => {
    it('should replace estimated usage with actual consumption', async () => {
      await store.settle('groq_text', reservationId, 75);

      expect(updateMock).toHaveBeenCalledWith(
        {
          units: 75,
        },
        {
          where: {
            id: reservationId,
            scope: 'groq_text',
          },
          transaction,
        },
      );
    });
  });

  describe('Database failures', () => {
    it('should return HTTP 503 when acquiring the usage lock fails', async () => {
      query.mockReset();

      query.mockRejectedValueOnce(new Error('Database unavailable'));

      await expect(store.reserve('groq_text', () => 100)).rejects.toMatchObject({
        statusCode: 503,
        code: 'AI_USAGE_UNAVAILABLE',
      });

      expect(createMock).not.toHaveBeenCalled();
    });

    it('should return HTTP 503 when database time is unavailable', async () => {
      query.mockReset();

      query.mockResolvedValueOnce([]);
      query.mockResolvedValueOnce([]);

      await expect(store.reserve('groq_text', () => 100)).rejects.toMatchObject({
        statusCode: 503,
        code: 'AI_USAGE_UNAVAILABLE',
      });

      expect(createMock).not.toHaveBeenCalled();
    });

    it('should return HTTP 503 when reservation persistence fails', async () => {
      createMock.mockRejectedValueOnce(new Error('Database unavailable'));

      await expect(store.reserve('groq_text', () => 100)).rejects.toMatchObject({
        statusCode: 503,
        code: 'AI_USAGE_UNAVAILABLE',
      });
    });

    it('should return HTTP 503 when settlement persistence fails', async () => {
      updateMock.mockRejectedValueOnce(new Error('Database unavailable'));

      await expect(store.settle('groq_text', reservationId, 75)).rejects.toMatchObject({
        statusCode: 503,
        code: 'AI_USAGE_UNAVAILABLE',
      });
    });
  });
});
