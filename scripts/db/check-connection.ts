import 'dotenv/config';

import { createDatabase } from '../../src/config/database.js';

async function main() {
  const database = createDatabase(process.env);

  try {
    await database.authenticate();

    console.log('Database connection established successfully.');
  } finally {
    await database.close();
  }
}

main().catch(() => {
  console.error('Failed to establish database connection.');

  process.exitCode = 1;
});
