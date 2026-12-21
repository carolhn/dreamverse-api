import { AppError } from '../errors/app-error.js';
import type { createAccountDeletionService } from '../services/account-deletion.service.js';
import type { RequestHandler } from 'express';

type AccountDeletionService = ReturnType<typeof createAccountDeletionService>;

export function createAccountDeletionController(accountDeletionService: AccountDeletionService) {
  const deleteAccount: RequestHandler = async (req, res) => {
    if (!req.authUser) {
      throw new AppError('Authentication is required.', 401, 'UNAUTHORIZED');
    }

    await accountDeletionService.deleteAccount(req.authUser.id);

    res.status(204).end();
  };

  return {
    deleteAccount,
  };
}
