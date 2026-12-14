import 'dotenv/config';
import { Client } from 'pg';

import { parseDatabaseEnv } from '../../src/config/database-env.js';

async function main() {
  const env = parseDatabaseEnv(process.env);

  const client = new Client({
    connectionString: env.DATABASE_URL,
    connectionTimeoutMillis: 5000,
  });

  try {
    await client.connect();

    await client.query('SELECT 1');

    console.log('Database connection established successfully.');
  } finally {
    await client.end();
  }
}

main().catch(() => {
  console.error('Failed to establish database connection.');

  process.exitCode = 1;
});
