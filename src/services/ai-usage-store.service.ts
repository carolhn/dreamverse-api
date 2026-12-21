import { Op, QueryTypes, Transaction } from 'sequelize';
import { AppError } from '../errors/app-error.js';
import { AiUsageEntry } from '../models/index.js';
import type { AiUsageScope } from '../models/ai-usage.model.js';
import type { Sequelize } from 'sequelize';

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

const LOCK_NAMESPACE = 42017;

const SCOPE_LOCK_IDS: Record<AiUsageScope, number> = {
  groq_text: 1,
  groq_transcription: 2,
  cloudflare: 3,
};

export interface UsageSnapshotEntry {
  units: number;
  timestamp: number;
}

type UsageDecision = (entries: readonly UsageSnapshotEntry[], timestamp: number) => number | null;

export function createAiUsageStore(database: Sequelize) {
  async function withScopeLock<T>(
    scope: AiUsageScope,
    callback: (transaction: Transaction) => Promise<T>,
  ): Promise<T> {
    try {
      return await database.transaction(
        {
          isolationLevel: Transaction.ISOLATION_LEVELS.READ_COMMITTED,
        },
        async (transaction) => {
          await database.query('SELECT pg_advisory_xact_lock(:namespace, :scopeId)', {
            replacements: {
              namespace: LOCK_NAMESPACE,
              scopeId: SCOPE_LOCK_IDS[scope],
            },
            type: QueryTypes.SELECT,
            transaction,
          });

          return callback(transaction);
        },
      );
    } catch {
      throw new AppError(
        'AI usage control is temporarily unavailable.',
        503,
        'AI_USAGE_UNAVAILABLE',
      );
    }
  }

  async function reserve(scope: AiUsageScope, decide: UsageDecision): Promise<string | null> {
    return withScopeLock(scope, async (transaction) => {
      const rows = await database.query<{ reservedAt: Date }>(
        'SELECT clock_timestamp() AS "reservedAt"',
        {
          type: QueryTypes.SELECT,
          transaction,
        },
      );

      const reservedAt = rows[0]?.reservedAt;

      if (!reservedAt) {
        throw new Error('Unable to retrieve database time.');
      }

      const timestamp = reservedAt.getTime();

      const dayStart = Math.floor(timestamp / DAY_MS) * DAY_MS;

      const cutoff = new Date(Math.min(dayStart, timestamp - HOUR_MS));

      await AiUsageEntry.destroy({
        where: {
          scope,
          reservedAt: {
            [Op.lt]: cutoff,
          },
        },
        transaction,
      });

      const entries = await AiUsageEntry.findAll({
        where: {
          scope,
          reservedAt: {
            [Op.gte]: cutoff,
          },
        },
        attributes: ['units', 'reservedAt'],
        transaction,
      });

      const snapshot: UsageSnapshotEntry[] = entries.map((entry) => ({
        units: entry.units,
        timestamp: entry.reservedAt.getTime(),
      }));

      const units = decide(snapshot, timestamp);

      if (units === null) {
        return null;
      }

      const reservation = await AiUsageEntry.create(
        {
          scope,
          units,
          reservedAt,
        },
        { transaction },
      );

      return reservation.id;
    });
  }

  async function settle(scope: AiUsageScope, reservationId: string, units: number): Promise<void> {
    await withScopeLock(scope, async (transaction) => {
      await AiUsageEntry.update(
        {
          units,
        },
        {
          where: {
            id: reservationId,
            scope,
          },
          transaction,
        },
      );
    });
  }

  return {
    reserve,
    settle,
  };
}
