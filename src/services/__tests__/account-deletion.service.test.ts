import { Op } from 'sequelize';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createAccountDeletionService } from '../account-deletion.service.js';
import { lockAccount } from '../account-lock.service.js';

const mocks = vi.hoisted(() => {
  const database = {
    transaction: vi.fn(),
  };

  return {
    database,
    accountDeletion: {
      sequelize: database as typeof database | undefined,
      findOrCreate: vi.fn(),
      findByPk: vi.fn(),
    },
    user: {
      findByPk: vi.fn(),
      destroy: vi.fn(),
    },
    dream: {
      findAll: vi.fn(),
    },
    dreamImage: {
      findAll: vi.fn(),
    },
    updateDeletion: vi.fn(),
  };
});

vi.mock('../account-lock.service.js', () => ({
  lockAccount: vi.fn(),
}));

vi.mock('../../models/index.js', () => ({
  AccountDeletion: mocks.accountDeletion,
  User: mocks.user,
  Dream: mocks.dream,
  DreamImage: mocks.dreamImage,
}));

describe('Account Deletion Service', () => {
  const userId = 'a5a0b1e2-1e3b-4e1b-8ad1-123456789012';

  const dreamId = 'b5a0b1e2-1e3b-4e1b-8ad1-123456789012';

  const storageKey = `${userId}/${dreamId}/image.jpg`;

  const transaction = {
    LOCK: {
      UPDATE: 'UPDATE',
    },
  };

  const deletion = {
    userId,
    requestedAt: new Date(),
    completedAt: null,
    update: mocks.updateDeletion,
  };

  const storageService = {
    remove: vi.fn(),
    listUserImageKeys: vi.fn(),
  };

  const draftService = {
    discardAll: vi.fn(),
  };

  const authAdmin = {
    deleteUser: vi.fn(),
  };

  beforeEach(() => {
    vi.resetAllMocks();

    vi.mocked(lockAccount).mockResolvedValue(undefined);

    mocks.accountDeletion.sequelize = mocks.database;

    mocks.database.transaction.mockImplementation(
      async (callback: (currentTransaction: typeof transaction) => Promise<unknown>) =>
        callback(transaction),
    );

    mocks.accountDeletion.findOrCreate.mockResolvedValue([deletion, true]);

    mocks.accountDeletion.findByPk.mockResolvedValue(deletion);
    mocks.user.findByPk.mockResolvedValue({ id: userId });
    mocks.user.destroy.mockResolvedValue(1);
    mocks.dream.findAll.mockResolvedValue([
      {
        id: dreamId,
      },
    ]);
    mocks.dreamImage.findAll.mockResolvedValue([
      {
        storageKey,
      },
    ]);
    mocks.updateDeletion.mockResolvedValue(undefined);

    storageService.remove.mockResolvedValue(undefined);
    storageService.listUserImageKeys.mockResolvedValue([]);
    authAdmin.deleteUser.mockResolvedValue({
      error: null,
    });
  });

  function createService() {
    return createAccountDeletionService(storageService, draftService, authAdmin);
  }

  describe('Successful account deletion', () => {
    it('should delete the account and associated data in the correct order', async () => {
      const service = createService();

      await expect(service.deleteAccount(userId)).resolves.toBeUndefined();

      expect(mocks.accountDeletion.findOrCreate).toHaveBeenCalledWith({
        where: {
          userId,
        },
        defaults: {
          userId,
        },
        transaction,
      });

      expect(lockAccount).toHaveBeenCalledWith(userId, transaction);
      expect(lockAccount).toHaveBeenCalledBefore(mocks.accountDeletion.findOrCreate);
      expect(lockAccount).toHaveBeenCalledWith(userId, transaction);
      expect(lockAccount).toHaveBeenCalledBefore(mocks.accountDeletion.findOrCreate);
      expect(draftService.discardAll).toHaveBeenCalledWith(userId);
      expect(storageService.remove).toHaveBeenCalledWith([storageKey]);
      expect(mocks.user.destroy).toHaveBeenCalledWith({
        where: {
          id: userId,
        },
        transaction,
      });

      expect(authAdmin.deleteUser).toHaveBeenCalledWith(userId, false);

      expect(mocks.updateDeletion).toHaveBeenCalledWith(
        {
          completedAt: expect.any(Date),
        },
        {
          transaction,
        },
      );

      expect(mocks.accountDeletion.findOrCreate).toHaveBeenCalledBefore(draftService.discardAll);

      expect(storageService.remove).toHaveBeenCalledBefore(mocks.user.destroy);

      expect(mocks.user.destroy).toHaveBeenCalledBefore(authAdmin.deleteUser);

      expect(authAdmin.deleteUser).toHaveBeenCalledBefore(mocks.updateDeletion);
    });

    it('should retrieve only dreams and images belonging to the account', async () => {
      const service = createService();

      await service.deleteAccount(userId);

      expect(mocks.dream.findAll).toHaveBeenCalledWith({
        where: {
          userId,
        },
        attributes: ['id'],
        transaction,
        lock: transaction.LOCK.UPDATE,
      });

      expect(mocks.dreamImage.findAll).toHaveBeenCalledWith({
        where: {
          dreamId: {
            [Op.in]: [dreamId],
          },
        },
        attributes: ['storageKey'],
        transaction,
      });
    });

    it('should delete accounts without dreams', async () => {
      mocks.dream.findAll.mockResolvedValue([]);

      const service = createService();

      await service.deleteAccount(userId);

      expect(mocks.dreamImage.findAll).not.toHaveBeenCalled();

      expect(storageService.remove).not.toHaveBeenCalled();

      expect(mocks.user.destroy).toHaveBeenCalledOnce();

      expect(authAdmin.deleteUser).toHaveBeenCalledOnce();
    });

    it('should delete accounts without stored images', async () => {
      mocks.dreamImage.findAll.mockResolvedValue([]);

      const service = createService();

      await service.deleteAccount(userId);

      expect(storageService.remove).not.toHaveBeenCalled();

      expect(mocks.user.destroy).toHaveBeenCalledOnce();

      expect(authAdmin.deleteUser).toHaveBeenCalledOnce();
    });

    it('should remove stored images in batches', async () => {
      const images = Array.from({ length: 205 }, (_, index) => ({
        storageKey: `${userId}/${dreamId}/image-${index}.jpg`,
      }));

      mocks.dreamImage.findAll.mockResolvedValue(images);

      const service = createService();

      await service.deleteAccount(userId);

      expect(storageService.remove).toHaveBeenCalledTimes(3);

      const storageKeys = images.map((image) => image.storageKey);

      expect(storageService.remove).toHaveBeenNthCalledWith(1, storageKeys.slice(0, 100));

      expect(storageService.remove).toHaveBeenNthCalledWith(2, storageKeys.slice(100, 200));

      expect(storageService.remove).toHaveBeenNthCalledWith(3, storageKeys.slice(200));
    });
  });

  describe('Repeated account deletion', () => {
    it('should skip deletion operations for an already completed request', async () => {
      const completedDeletion = {
        ...deletion,
        completedAt: new Date(),
      };

      mocks.accountDeletion.findOrCreate.mockResolvedValue([completedDeletion, false]);

      mocks.accountDeletion.findByPk.mockResolvedValue(completedDeletion);

      const service = createService();

      await service.deleteAccount(userId);

      expect(storageService.remove).not.toHaveBeenCalled();

      expect(mocks.user.destroy).not.toHaveBeenCalled();

      expect(authAdmin.deleteUser).not.toHaveBeenCalled();

      expect(mocks.updateDeletion).not.toHaveBeenCalled();
    });

    it('should complete deletion when the authentication account no longer exists', async () => {
      authAdmin.deleteUser.mockResolvedValue({
        error: {
          code: 'user_not_found',
        },
      });

      const service = createService();

      await expect(service.deleteAccount(userId)).resolves.toBeUndefined();

      expect(mocks.updateDeletion).toHaveBeenCalledOnce();
    });
  });

  describe('Database failures', () => {
    it('should reject deletion when the database is not initialized', async () => {
      mocks.accountDeletion.sequelize = undefined;

      const service = createService();

      await expect(service.deleteAccount(userId)).rejects.toMatchObject({
        statusCode: 500,
        code: 'DATABASE_NOT_INITIALIZED',
      });

      expect(storageService.remove).not.toHaveBeenCalled();

      expect(authAdmin.deleteUser).not.toHaveBeenCalled();
    });

    it('should stop deletion when the deletion request cannot be persisted', async () => {
      mocks.accountDeletion.findOrCreate.mockRejectedValue(new Error('Database unavailable'));

      const service = createService();

      await expect(service.deleteAccount(userId)).rejects.toMatchObject({
        statusCode: 503,
        code: 'ACCOUNT_DELETION_FAILED',
      });

      expect(draftService.discardAll).not.toHaveBeenCalled();

      expect(storageService.remove).not.toHaveBeenCalled();

      expect(mocks.user.destroy).not.toHaveBeenCalled();

      expect(authAdmin.deleteUser).not.toHaveBeenCalled();
    });

    it('should handle a missing account deletion request', async () => {
      mocks.accountDeletion.findByPk.mockResolvedValue(null);

      const service = createService();

      await expect(service.deleteAccount(userId)).rejects.toMatchObject({
        statusCode: 503,
        code: 'ACCOUNT_DELETION_FAILED',
      });

      expect(mocks.user.destroy).not.toHaveBeenCalled();

      expect(authAdmin.deleteUser).not.toHaveBeenCalled();
    });

    it('should not delete the authentication account when local deletion fails', async () => {
      mocks.user.destroy.mockRejectedValue(new Error('Database deletion failed'));

      const service = createService();

      await expect(service.deleteAccount(userId)).rejects.toMatchObject({
        statusCode: 503,
        code: 'ACCOUNT_DELETION_FAILED',
      });

      expect(authAdmin.deleteUser).not.toHaveBeenCalled();

      expect(mocks.updateDeletion).not.toHaveBeenCalled();
    });

    it('should return a controlled error when deletion completion cannot be persisted', async () => {
      mocks.updateDeletion.mockRejectedValue(new Error('Database update failed'));

      const service = createService();

      await expect(service.deleteAccount(userId)).rejects.toMatchObject({
        statusCode: 503,
        code: 'ACCOUNT_DELETION_FAILED',
      });

      expect(authAdmin.deleteUser).toHaveBeenCalledWith(userId, false);
    });
  });

  describe('Storage failures', () => {
    it('should preserve local account data when image deletion fails', async () => {
      storageService.remove.mockRejectedValue(new Error('Storage unavailable'));

      const service = createService();

      await expect(service.deleteAccount(userId)).rejects.toMatchObject({
        statusCode: 503,
        code: 'ACCOUNT_DELETION_FAILED',
      });

      expect(mocks.user.destroy).not.toHaveBeenCalled();

      expect(authAdmin.deleteUser).not.toHaveBeenCalled();

      expect(mocks.updateDeletion).not.toHaveBeenCalled();
    });
  });

  describe('Authentication failures', () => {
    it('should keep the account deletion pending when authentication deletion fails', async () => {
      authAdmin.deleteUser.mockResolvedValue({
        error: {
          code: 'unexpected_failure',
          status: 503,
        },
      });

      const service = createService();

      await expect(service.deleteAccount(userId)).rejects.toMatchObject({
        statusCode: 503,
        code: 'ACCOUNT_DELETION_FAILED',
      });

      expect(mocks.user.destroy).toHaveBeenCalledOnce();

      expect(mocks.updateDeletion).not.toHaveBeenCalled();
    });
  });

  describe('Orphan image cleanup', () => {
    it('should remove registered and orphan images without duplicates', async () => {
      const orphanKey = `${userId}/${dreamId}/orphan.jpg`;

      storageService.listUserImageKeys.mockResolvedValueOnce([storageKey, orphanKey]);

      const service = createService();

      await service.deleteAccount(userId);

      expect(storageService.listUserImageKeys).toHaveBeenCalledExactlyOnceWith(userId);

      expect(storageService.remove).toHaveBeenCalledExactlyOnceWith([storageKey, orphanKey]);

      expect(storageService.remove).toHaveBeenCalledBefore(mocks.user.destroy);
    });

    it('should remove orphan images even when the user has no dreams', async () => {
      const orphanKey = `${userId}/${dreamId}/orphan.jpg`;

      mocks.dream.findAll.mockResolvedValueOnce([]);

      storageService.listUserImageKeys.mockResolvedValueOnce([orphanKey]);

      const service = createService();

      await service.deleteAccount(userId);

      expect(mocks.dreamImage.findAll).not.toHaveBeenCalled();

      expect(storageService.remove).toHaveBeenCalledExactlyOnceWith([orphanKey]);
    });

    it('should preserve account data when storage listing fails', async () => {
      storageService.listUserImageKeys.mockRejectedValueOnce(new Error('Storage listing failed.'));

      const service = createService();

      await expect(service.deleteAccount(userId)).rejects.toMatchObject({
        statusCode: 503,
        code: 'ACCOUNT_DELETION_FAILED',
      });

      expect(storageService.remove).not.toHaveBeenCalled();
      expect(mocks.user.destroy).not.toHaveBeenCalled();
      expect(authAdmin.deleteUser).not.toHaveBeenCalled();
      expect(mocks.updateDeletion).not.toHaveBeenCalled();
    });
  });
});
