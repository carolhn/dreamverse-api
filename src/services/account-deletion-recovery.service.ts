import { AccountDeletion } from '../models/index.js';
import type { createAccountDeletionService } from './account-deletion.service.js';

type AccountDeletionService = Pick<
  ReturnType<typeof createAccountDeletionService>,
  'deleteAccount'
>;

export async function retryPendingAccountDeletions(accountDeletionService: AccountDeletionService) {
  const pendingDeletions = await AccountDeletion.findAll({
    where: {
      completedAt: null,
    },
    attributes: ['userId'],
    order: [
      ['requestedAt', 'ASC'],
      ['userId', 'ASC'],
    ],
  });

  let completed = 0;
  let failed = 0;

  for (const deletion of pendingDeletions) {
    try {
      await accountDeletionService.deleteAccount(deletion.userId);

      completed++;
    } catch {
      failed++;
    }
  }

  return {
    processed: pendingDeletions.length,
    completed,
    failed,
  };
}
