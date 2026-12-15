import 'dotenv/config';

import { createApp } from './app.js';
import { createDatabase } from './config/database.js';
import { parseEnv, parseSupabaseEnv } from './config/env.js';
import { startModels } from './database/models/index.js';

async function startServer(): Promise<void> {
  const env = parseEnv(process.env);

  parseSupabaseEnv(process.env);

  const database = createDatabase(process.env);

  try {
    await database.authenticate();

    startModels(database);

    const app = createApp();

    app.listen(env.PORT, () => {
      console.log(`DreamVerse API running at http://localhost:${env.PORT}`);
      console.log(`Node environment: ${env.NODE_ENV}`);
      console.log(`Application environment: ${env.APP_ENV}`);
    });
  } catch (error) {
    await database.close();

    throw error;
  }
}

startServer().catch(() => {
  console.error('Failed to start DreamVerse API.');

  process.exitCode = 1;
});
