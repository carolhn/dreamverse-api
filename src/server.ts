import 'dotenv/config';
import { createApp } from './app.js';
import { createDatabase } from './config/database.js';
import { parseAiEnv, parseEnv, parseStorageEnv, parseSupabaseEnv } from './config/env.js';
import { createAudioUploadMiddleware } from './middlewares/audio-upload.middleware.js';
import { startModels } from './models/index.js';
import { createAiUsageService } from './services/ai-usage.service.js';
import { createAiService } from './services/ai.service.js';
import { createDreamImageService } from './services/dream-image.service.js';
import { createImageDraftService } from './services/image-draft.service.js';
import { createImageService } from './services/image.service.js';
import { createStorageService } from './services/storage.service.js';
import { createTranscriptionService } from './services/transcription.service.js';

async function startServer(): Promise<void> {
  const env = parseEnv(process.env);

  parseSupabaseEnv(process.env);

  const aiEnv = parseAiEnv(process.env);

  const storageEnv = parseStorageEnv(process.env);

  const usageService = createAiUsageService(aiEnv);

  const aiService = createAiService(aiEnv, usageService);

  const transcriptionService = createTranscriptionService(aiEnv, usageService);

  const imageService = createImageService(aiEnv, usageService);

  const draftService = createImageDraftService();

  const storageService = createStorageService(storageEnv);

  const dreamImageService = createDreamImageService(storageService, draftService);

  const audioUpload = createAudioUploadMiddleware(aiEnv);

  const database = createDatabase(process.env);

  try {
    await database.authenticate();

    startModels(database);

    const app = createApp(aiService, transcriptionService, audioUpload, {
      imageService,
      draftService,
      dreamImageService,
    });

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
