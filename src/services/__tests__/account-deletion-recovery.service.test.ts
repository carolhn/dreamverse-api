import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppError } from '../../errors/app-error.js';
import { retryPendingAccountDeletions } from '../account-deletion-recovery.service.js';

const mocks = vi.hoisted(() => ({
  findAll: vi.fn(),
}));

vi.mock('../../models/index.js', () => ({
  AccountDeletion: {
    findAll: mocks.findAll,
  },
}));

describe('Account Deletion Recovery Service', () => {
  const firstUserId = '550e8400-e29b-41d4-a716-446655440001';
  const secondUserId = '550e8400-e29b-41d4-a716-446655440002';

  const accountDeletionService = {
    deleteAccount: vi.fn<(userId: string) => Promise<void>>(),
  };

  beforeEach(() => {
    vi.resetAllMocks();

    mocks.findAll.mockResolvedValue([]);

    accountDeletionService.deleteAccount.mockResolvedValue(undefined);
  });

  it('should retrieve only pending account deletions', async () => {
    await retryPendingAccountDeletions(accountDeletionService);

    expect(mocks.findAll).toHaveBeenCalledExactlyOnceWith({
      where: {
        completedAt: null,
      },
      attributes: ['userId'],
      order: [
        ['requestedAt', 'ASC'],
        ['userId', 'ASC'],
      ],
    });
  });

  it('should return an empty result when there are no pending deletions', async () => {
    const result = await retryPendingAccountDeletions(accountDeletionService);

    expect(result).toEqual({
      processed: 0,
      completed: 0,
      failed: 0,
    });

    expect(accountDeletionService.deleteAccount).not.toHaveBeenCalled();
  });

  it('should successfully retry all pending account deletions', async () => {
    mocks.findAll.mockResolvedValue([
      {
        userId: firstUserId,
      },
      {
        userId: secondUserId,
      },
    ]);

    const result = await retryPendingAccountDeletions(accountDeletionService);

    expect(result).toEqual({
      processed: 2,
      completed: 2,
      failed: 0,
    });

    expect(accountDeletionService.deleteAccount).toHaveBeenCalledTimes(2);

    expect(accountDeletionService.deleteAccount).toHaveBeenNthCalledWith(1, firstUserId);

    expect(accountDeletionService.deleteAccount).toHaveBeenNthCalledWith(2, secondUserId);
  });

  it('should continue processing when an account deletion fails', async () => {
    mocks.findAll.mockResolvedValue([
      {
        userId: firstUserId,
      },
      {
        userId: secondUserId,
      },
    ]);

    accountDeletionService.deleteAccount.mockRejectedValueOnce(
      new AppError('Account deletion could not be completed.', 503, 'ACCOUNT_DELETION_FAILED'),
    );

    const result = await retryPendingAccountDeletions(accountDeletionService);

    expect(result).toEqual({
      processed: 2,
      completed: 1,
      failed: 1,
    });

    expect(accountDeletionService.deleteAccount).toHaveBeenCalledTimes(2);

    expect(accountDeletionService.deleteAccount).toHaveBeenNthCalledWith(2, secondUserId);
  });

  it('should report failures when all account deletions fail', async () => {
    mocks.findAll.mockResolvedValue([
      {
        userId: firstUserId,
      },
      {
        userId: secondUserId,
      },
    ]);

    accountDeletionService.deleteAccount.mockRejectedValue(new Error('Account deletion failed.'));

    const result = await retryPendingAccountDeletions(accountDeletionService);

    expect(result).toEqual({
      processed: 2,
      completed: 0,
      failed: 2,
    });
  });

  it('should propagate errors when pending deletions cannot be retrieved', async () => {
    const error = new Error('Database connection failed.');

    mocks.findAll.mockRejectedValueOnce(error);

    await expect(retryPendingAccountDeletions(accountDeletionService)).rejects.toBe(error);

    expect(accountDeletionService.deleteAccount).not.toHaveBeenCalled();
  });
});
