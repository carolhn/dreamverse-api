import 'dotenv/config';
import Groq from 'groq-sdk';
import { createReadStream } from 'node:fs';

const apiKey = process.env.GROQ_API_KEY;
const model = 'whisper-large-v3-turbo';

if (!apiKey) {
  throw new Error('GROQ_API_KEY is not configured');
}

const groq = new Groq({ apiKey });

async function main() {
  const startedAt = performance.now();

  const response = await groq.audio.transcriptions.create({
    file: createReadStream('scripts/poc/fixtures/dream.ogg'),
    model,
    language: 'pt',
    response_format: 'json',
    temperature: 0,
  });

  const duration = performance.now() - startedAt;

  console.log('\n--- DreamVerse Speech-to-Text POC ---\n');
  console.log(`Model: ${model}`);
  console.log(`Duration: ${duration.toFixed(0)} ms`);

  console.log('\nTranscription:\n');
  console.log(response.text);
}

main().catch((error: unknown) => {
  const status =
    typeof error === 'object' && error !== null && 'status' in error ? error.status : 'Unknown';

  console.error('Transcription API request failed. Status:', status);
  process.exitCode = 1;
});
