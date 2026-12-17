import 'dotenv/config';

import { createApp } from './app.js';
import { createDatabase } from './config/database.js';
import { parseAiEnv, parseEnv, parseSupabaseEnv } from './config/env.js';
import { createAudioUploadMiddleware } from './middlewares/audio-upload.middleware.js';
import { startModels } from './models/index.js';
import { createAiUsageService } from './services/ai-usage.service.js';
import { createAiService } from './services/ai.service.js';
import { createTranscriptionService } from './services/transcription.service.js';

async function startServer(): Promise<void> {
  const env = parseEnv(process.env);

  parseSupabaseEnv(process.env);

  const aiEnv = parseAiEnv(process.env);

  const usageService = createAiUsageService(aiEnv);
  const aiService = createAiService(aiEnv, usageService);
  const transcriptionService = createTranscriptionService(aiEnv, usageService);
  const audioUpload = createAudioUploadMiddleware(aiEnv);

  const database = createDatabase(process.env);

  try {
    await database.authenticate();

    startModels(database);

    const app = createApp(aiService, transcriptionService, audioUpload);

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
