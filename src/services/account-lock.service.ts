import { QueryTypes } from 'sequelize';
import { AppError } from '../errors/app-error.js';
import { AccountDeletion } from '../models/index.js';
import { requireDatabase } from './service.utils.js';
import type { Transaction } from 'sequelize';

const LOCK_NAMESPACE = 42021;

export async function lockAccount(userId: string, transaction: Transaction): Promise<void> {
  const database = requireDatabase(AccountDeletion.sequelize);

  if (!database) {
    throw new AppError('Database is not initialized.', 500, 'DATABASE_NOT_INITIALIZED');
  }

  try {
    await database.query('SELECT pg_advisory_xact_lock(:namespace, hashtext(:userId))', {
      replacements: {
        namespace: LOCK_NAMESPACE,
        userId,
      },
      type: QueryTypes.SELECT,
      transaction,
    });
  } catch {
    throw new AppError(
      'Account verification is temporarily unavailable.',
      503,
      'ACCOUNT_VERIFICATION_UNAVAILABLE',
    );
  }
}

export async function assertAccountWritable(
  userId: string,
  transaction: Transaction,
): Promise<void> {
  await lockAccount(userId, transaction);

  let deletion: AccountDeletion | null;

  try {
    deletion = await AccountDeletion.findByPk(userId, {
      attributes: ['userId'],
      transaction,
    });
  } catch {
    throw new AppError(
      'Account verification is temporarily unavailable.',
      503,
      'ACCOUNT_VERIFICATION_UNAVAILABLE',
    );
  }

  if (deletion) {
    throw new AppError('Account is unavailable.', 403, 'ACCOUNT_UNAVAILABLE');
  }
}

export async function withAccountWrite<T>(
  userId: string,
  operation: () => T | Promise<T>,
): Promise<T> {
  const database = requireDatabase(AccountDeletion.sequelize);

  if (!database) {
    throw new AppError('Database is not initialized.', 500, 'DATABASE_NOT_INITIALIZED');
  }

  return database.transaction(async (transaction) => {
    await assertAccountWritable(userId, transaction);

    return operation();
  });
}
