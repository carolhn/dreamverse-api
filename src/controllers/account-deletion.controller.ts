import { requireAuthUser } from './controller.utils.js';
import type { createAccountDeletionService } from '../services/account-deletion.service.js';
import type { RequestHandler } from 'express';

type AccountDeletionService = ReturnType<typeof createAccountDeletionService>;

export function createAccountDeletionController(accountDeletionService: AccountDeletionService) {
  const deleteAccount: RequestHandler = async (req, res) => {
    const user = requireAuthUser(req);

    await accountDeletionService.deleteAccount(user.id);

    res.status(204).end();
  };

  return {
    deleteAccount,
  };
}
