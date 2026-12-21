import 'dotenv/config';
import { createDatabase } from '../../src/config/database.js';
import { parseStorageEnv } from '../../src/config/env.js';
import { createSupabaseAdmin } from '../../src/config/supabase.js';
import { startModels } from '../../src/models/index.js';
import { retryPendingAccountDeletions } from '../../src/services/account-deletion-recovery.service.js';
import { createAccountDeletionService } from '../../src/services/account-deletion.service.js';
import { createImageDraftService } from '../../src/services/image-draft.service.js';
import { createStorageService } from '../../src/services/storage.service.js';

async function main(): Promise<void> {
  if (!process.argv.includes('--confirm')) {
    console.error('Confirmation required. Run with --confirm.');

    process.exitCode = 1;

    return;
  }

  const storageEnv = parseStorageEnv(process.env);

  const database = createDatabase(process.env);

  try {
    await database.authenticate();

    startModels(database);

    const storageService = createStorageService(storageEnv);

    const draftService = createImageDraftService();

    const supabaseAdmin = createSupabaseAdmin(storageEnv);

    const accountDeletionService = createAccountDeletionService(
      storageService,
      draftService,
      supabaseAdmin.auth.admin,
    );

    const result = await retryPendingAccountDeletions(accountDeletionService);

    console.log('Account deletion recovery completed.');

    console.table(result);

    if (result.failed > 0) {
      process.exitCode = 1;
    }
  } finally {
    await database.close();
  }
}

main().catch(() => {
  console.error('Failed to recover pending account deletions.');

  process.exitCode = 1;
});
