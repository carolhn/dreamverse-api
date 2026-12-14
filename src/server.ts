import 'dotenv/config';

import { createApp } from './app.js';
import { parseEnv } from './config/env.js';

const env = parseEnv(process.env);
const app = createApp();

app.listen(env.PORT, () => {
  console.log(`DreamVerse API running at http://localhost:${env.PORT}`);
  console.log(`Node environment: ${env.NODE_ENV}`);
  console.log(`Application environment: ${env.APP_ENV}`);
});
