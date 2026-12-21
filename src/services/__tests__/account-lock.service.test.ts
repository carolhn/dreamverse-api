import { QueryTypes } from 'sequelize';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { assertAccountWritable, lockAccount, withAccountWrite } from '../account-lock.service.js';
import type { Transaction } from 'sequelize';

const mocks = vi.hoisted(() => {
  const database = {
    query: vi.fn(),
    transaction: vi.fn(),
  };

  return {
    database,
    accountDeletion: {
      sequelize: database as typeof database | undefined,
      findByPk: vi.fn(),
    },
  };
});

vi.mock('../../models/index.js', () => ({
  AccountDeletion: mocks.accountDeletion,
}));

describe('Account Lock Service', () => {
  const userId = 'a5a0b1e2-1e3b-4e1b-8ad1-123456789012';

  const transaction = {} as Transaction;

  beforeEach(() => {
    vi.resetAllMocks();

    mocks.accountDeletion.sequelize = mocks.database;

    mocks.database.query.mockResolvedValue([]);

    mocks.accountDeletion.findByPk.mockResolvedValue(null);

    mocks.database.transaction.mockImplementation(
      async (callback: (currentTransaction: Transaction) => Promise<unknown>) =>
        callback(transaction),
    );
  });

  describe('Account locking', () => {
    it('should acquire a PostgreSQL advisory transaction lock', async () => {
      await expect(lockAccount(userId, transaction)).resolves.toBeUndefined();

      expect(mocks.database.query).toHaveBeenCalledExactlyOnceWith(
        'SELECT pg_advisory_xact_lock(:namespace, hashtext(:userId))',
        {
          replacements: {
            namespace: 42021,
            userId,
          },
          type: QueryTypes.SELECT,
          transaction,
        },
      );
    });

    it('should reject locking when the database is not initialized', async () => {
      mocks.accountDeletion.sequelize = undefined;

      await expect(lockAccount(userId, transaction)).rejects.toMatchObject({
        statusCode: 500,
        code: 'DATABASE_NOT_INITIALIZED',
      });

      expect(mocks.database.query).not.toHaveBeenCalled();
    });

    it('should return a service error when acquiring the lock fails', async () => {
      mocks.database.query.mockRejectedValueOnce(new Error('Database connection failed'));

      await expect(lockAccount(userId, transaction)).rejects.toMatchObject({
        statusCode: 503,
        code: 'ACCOUNT_VERIFICATION_UNAVAILABLE',
      });
    });
  });

  describe('Account write protection', () => {
    it('should allow writing when the account is available', async () => {
      await expect(assertAccountWritable(userId, transaction)).resolves.toBeUndefined();

      expect(mocks.accountDeletion.findByPk).toHaveBeenCalledExactlyOnceWith(userId, {
        attributes: ['userId'],
        transaction,
      });

      expect(mocks.database.query).toHaveBeenCalledBefore(mocks.accountDeletion.findByPk);
    });

    it('should prevent writing when account deletion is pending', async () => {
      mocks.accountDeletion.findByPk.mockResolvedValueOnce({
        userId,
        completedAt: null,
      });

      await expect(assertAccountWritable(userId, transaction)).rejects.toMatchObject({
        statusCode: 403,
        code: 'ACCOUNT_UNAVAILABLE',
      });
    });

    it('should prevent writing when account deletion is completed', async () => {
      mocks.accountDeletion.findByPk.mockResolvedValueOnce({
        userId,
        completedAt: new Date(),
      });

      await expect(assertAccountWritable(userId, transaction)).rejects.toMatchObject({
        statusCode: 403,
        code: 'ACCOUNT_UNAVAILABLE',
      });
    });

    it('should reject writing when account verification fails', async () => {
      mocks.accountDeletion.findByPk.mockRejectedValueOnce(new Error('Database connection failed'));

      await expect(assertAccountWritable(userId, transaction)).rejects.toMatchObject({
        statusCode: 503,
        code: 'ACCOUNT_VERIFICATION_UNAVAILABLE',
      });
    });

    it('should not verify the account when acquiring the lock fails', async () => {
      mocks.database.query.mockRejectedValueOnce(new Error('Unable to acquire lock'));

      await expect(assertAccountWritable(userId, transaction)).rejects.toMatchObject({
        statusCode: 503,
        code: 'ACCOUNT_VERIFICATION_UNAVAILABLE',
      });

      expect(mocks.accountDeletion.findByPk).not.toHaveBeenCalled();
    });
  });

  describe('Protected account operations', () => {
    it('should execute a synchronous operation when the account is available', async () => {
      const operation = vi.fn(() => 'operation-result');

      await expect(withAccountWrite(userId, operation)).resolves.toBe('operation-result');

      expect(mocks.database.transaction).toHaveBeenCalledOnce();

      expect(operation).toHaveBeenCalledOnce();
    });

    it('should support asynchronous operations', async () => {
      const operation = vi.fn().mockResolvedValue({
        id: 'test-draft-id',
      });

      await expect(withAccountWrite(userId, operation)).resolves.toEqual({
        id: 'test-draft-id',
      });

      expect(operation).toHaveBeenCalledOnce();
    });

    it('should acquire the account lock and verify availability before executing the operation', async () => {
      const operation = vi.fn();

      await withAccountWrite(userId, operation);

      expect(mocks.database.query).toHaveBeenCalledBefore(mocks.accountDeletion.findByPk);

      expect(mocks.accountDeletion.findByPk).toHaveBeenCalledBefore(operation);

      expect(mocks.accountDeletion.findByPk).toHaveBeenCalledWith(userId, {
        attributes: ['userId'],
        transaction,
      });
    });

    it('should reject operations when the database is not initialized', async () => {
      mocks.accountDeletion.sequelize = undefined;

      const operation = vi.fn();

      await expect(withAccountWrite(userId, operation)).rejects.toMatchObject({
        statusCode: 500,
        code: 'DATABASE_NOT_INITIALIZED',
      });

      expect(mocks.database.transaction).not.toHaveBeenCalled();

      expect(operation).not.toHaveBeenCalled();
    });

    it.each([
      ['pending', null],
      ['completed', new Date()],
    ] as const)(
      'should prevent operations when account deletion is %s',
      async (_status, completedAt) => {
        mocks.accountDeletion.findByPk.mockResolvedValueOnce({
          userId,
          completedAt,
        });

        const operation = vi.fn();

        await expect(withAccountWrite(userId, operation)).rejects.toMatchObject({
          statusCode: 403,
          code: 'ACCOUNT_UNAVAILABLE',
        });

        expect(operation).not.toHaveBeenCalled();
      },
    );

    it('should prevent operations when acquiring the account lock fails', async () => {
      mocks.database.query.mockRejectedValueOnce(new Error('Database connection failed'));

      const operation = vi.fn();

      await expect(withAccountWrite(userId, operation)).rejects.toMatchObject({
        statusCode: 503,
        code: 'ACCOUNT_VERIFICATION_UNAVAILABLE',
      });

      expect(operation).not.toHaveBeenCalled();

      expect(mocks.accountDeletion.findByPk).not.toHaveBeenCalled();
    });

    it('should prevent operations when account verification fails', async () => {
      mocks.accountDeletion.findByPk.mockRejectedValueOnce(new Error('Database connection failed'));

      const operation = vi.fn();

      await expect(withAccountWrite(userId, operation)).rejects.toMatchObject({
        statusCode: 503,
        code: 'ACCOUNT_VERIFICATION_UNAVAILABLE',
      });

      expect(operation).not.toHaveBeenCalled();
    });

    it('should propagate errors from the protected operation', async () => {
      const error = new Error('Operation failed');

      const operation = vi.fn().mockRejectedValueOnce(error);

      await expect(withAccountWrite(userId, operation)).rejects.toBe(error);

      expect(operation).toHaveBeenCalledOnce();
    });
  });
});
