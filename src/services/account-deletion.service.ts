import { Op } from 'sequelize';
import { AppError } from '../errors/app-error.js';
import { AccountDeletion, Dream, DreamImage, User } from '../models/index.js';
import { lockAccount } from './account-lock.service.js';
import type { createSupabaseAdmin } from '../config/supabase.js';
import type { createImageDraftService } from './image-draft.service.js';
import type { createStorageService } from './storage.service.js';
import type { Transaction } from 'sequelize';

type StorageService = Pick<ReturnType<typeof createStorageService>, 'remove' | 'listUserImageKeys'>;

type DraftService = Pick<ReturnType<typeof createImageDraftService>, 'discardAll'>;

type AuthAdmin = Pick<ReturnType<typeof createSupabaseAdmin>['auth']['admin'], 'deleteUser'>;

const STORAGE_BATCH_SIZE = 100;

function getDatabase() {
  const database = AccountDeletion.sequelize;

  if (!database) {
    throw new AppError('Database is not initialized.', 500, 'DATABASE_NOT_INITIALIZED');
  }

  return database;
}

async function requireDeletion(userId: string, transaction: Transaction): Promise<AccountDeletion> {
  const deletion = await AccountDeletion.findByPk(userId, {
    transaction,
    lock: transaction.LOCK.UPDATE,
  });

  if (!deletion) {
    throw new AppError('Account deletion request not found.', 500, 'ACCOUNT_DELETION_NOT_FOUND');
  }

  return deletion;
}

export function createAccountDeletionService(
  storageService: StorageService,
  draftService: DraftService,
  authAdmin: AuthAdmin,
) {
  async function deleteAccount(userId: string): Promise<void> {
    const database = getDatabase();

    try {
      await database.transaction(async (transaction) => {
        await lockAccount(userId, transaction);

        await AccountDeletion.findOrCreate({
          where: {
            userId,
          },
          defaults: {
            userId,
          },
          transaction,
        });
      });

      draftService.discardAll(userId);

      await database.transaction(async (transaction) => {
        const deletion = await requireDeletion(userId, transaction);

        if (deletion.completedAt !== null) {
          return;
        }

        await User.findByPk(userId, {
          transaction,
          lock: transaction.LOCK.UPDATE,
        });

        const dreams = await Dream.findAll({
          where: {
            userId,
          },
          attributes: ['id'],
          transaction,
          lock: transaction.LOCK.UPDATE,
        });

        const storageKeys: string[] = [];

        if (dreams.length > 0) {
          const images = await DreamImage.findAll({
            where: {
              dreamId: {
                [Op.in]: dreams.map((dream) => dream.id),
              },
            },
            attributes: ['storageKey'],
            transaction,
          });

          storageKeys.push(...images.map((image) => image.storageKey));
        }

        const userImageKeys = await storageService.listUserImageKeys(userId);

        const uniqueStorageKeys = [...new Set([...storageKeys, ...userImageKeys])];

        for (let index = 0; index < uniqueStorageKeys.length; index += STORAGE_BATCH_SIZE) {
          await storageService.remove(uniqueStorageKeys.slice(index, index + STORAGE_BATCH_SIZE));
        }

        await User.destroy({
          where: {
            id: userId,
          },
          transaction,
        });
      });

      await database.transaction(async (transaction) => {
        const deletion = await requireDeletion(userId, transaction);

        if (deletion.completedAt !== null) {
          return;
        }

        const { error } = await authAdmin.deleteUser(userId, false);

        if (error && error.code !== 'user_not_found') {
          throw new AppError(
            'Unable to delete authentication account.',
            503,
            'AUTH_ACCOUNT_DELETION_FAILED',
          );
        }

        await deletion.update(
          {
            completedAt: new Date(),
          },
          {
            transaction,
          },
        );
      });
    } catch {
      throw new AppError(
        'Account deletion could not be completed. Please try again later.',
        503,
        'ACCOUNT_DELETION_FAILED',
      );
    }
  }

  return {
    deleteAccount,
  };
}
