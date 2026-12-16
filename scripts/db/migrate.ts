import 'dotenv/config';

import { createDatabase } from '../../src/config/database.js';
import { createMigrator } from '../../src/migrations/migrator.js';

async function main() {
  const command = process.argv[2];
  const database = createDatabase(process.env);

  try {
    const migrator = createMigrator(database);

    switch (command) {
      case 'up':
        await migrator.up();
        break;

      case 'down':
        await migrator.down();
        break;

      case 'status': {
        const executed = await migrator.executed();
        const pending = await migrator.pending();

        console.log('Executed migrations:');
        console.table(executed);

        console.log('Pending migrations:');
        console.table(pending);
        break;
      }

      default:
        throw new Error('Invalid migration command.');
    }
  } finally {
    await database.close();
  }
}

main().catch(() => {
  console.error('Failed to execute migration command.');

  process.exitCode = 1;
});
