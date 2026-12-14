import 'dotenv/config';
import { mkdir, writeFile } from 'node:fs/promises';

const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
const apiToken = process.env.CLOUDFLARE_API_TOKEN;

const model = '@cf/black-forest-labs/flux-1-schnell';

if (!accountId || !apiToken) {
  throw new Error('Cloudflare credentials are not configured');
}

const prompt = `
A surreal dreamlike illustration of a person falling
from a great height while another person reaches out
and catches them.

A celestial sky, soft clouds, deep blue and purple tones,
gentle lighting, ethereal atmosphere, symbolic composition,
cinematic digital art, no text, no watermark.
`;

interface CloudflareResponse {
  success: boolean;
  result?: {
    image?: string;
  };
  errors?: {
    code: number;
    message: string;
  }[];
}

async function main() {
  const startedAt = performance.now();

  const response = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${model}`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        prompt,
        steps: 4,
      }),
      signal: AbortSignal.timeout(60_000),
    },
  );

  const data = (await response.json()) as CloudflareResponse;

  if (!response.ok || !data.success || !data.result?.image) {
    throw new Error(
      `Image generation failed. Status: ${response.status}. ` +
        `Error codes: ${data.errors?.map((error) => error.code).join(', ') ?? 'Unknown'}`,
    );
  }

  const duration = performance.now() - startedAt;

  const outputDirectory = 'scripts/poc/output';
  const outputPath = `${outputDirectory}/dream.jpg`;

  await mkdir(outputDirectory, { recursive: true });

  const image = Buffer.from(data.result.image, 'base64');

  await writeFile(outputPath, image);

  console.log('\n--- DreamVerse Image Generation POC ---\n');
  console.log(`Model: ${model}`);
  console.log(`Duration: ${duration.toFixed(0)} ms`);
  console.log(`Image size: ${image.length} bytes`);
  console.log(`Image saved at: ${outputPath}`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Unknown error');

  process.exitCode = 1;
});
