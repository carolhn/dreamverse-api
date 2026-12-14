import 'dotenv/config';

declare const process: {
  env: Record<string, string | undefined>;
  exitCode?: number;
};

const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
const apiToken = process.env.CLOUDFLARE_API_TOKEN;

const model = '@cf/openai/gpt-oss-20b';

if (!accountId || !apiToken) {
  throw new Error('Cloudflare credentials are not configured');
}

const dream = 'Sonhei que estava caindo de um lugar alto e uma pessoa me segurou.';

const prompt = `
Você é o assistente de inteligência artificial do DreamVerse.

Analise o seguinte relato fictício de sonho:

"${dream}"

Responda em português do Brasil, de forma acolhedora e objetiva.

Inclua:
- Um título para o sonho.
- Possíveis interpretações simbólicas.
- Possíveis emoções relacionadas.
- Elementos presentes no sonho.
- Uma pergunta para continuar a conversa.

Não faça diagnósticos psicológicos, previsões ou afirmações
sobre significados absolutos dos sonhos.
`;

interface CloudflareResponse {
  choices?: {
    message: {
      content: string;
    };
  }[];
  usage?: {
    total_tokens: number;
  };
}

async function main() {
  const startedAt = performance.now();

  const response = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/v1/chat/completions`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        messages: [
          {
            role: 'user',
            content: prompt,
          },
        ],
        max_tokens: 1024,
      }),
      signal: AbortSignal.timeout(60_000),
    },
  );

  if (!response.ok) {
    throw new Error(`Cloudflare API request failed. Status: ${response.status}`);
  }

  const data = (await response.json()) as CloudflareResponse;
  const duration = performance.now() - startedAt;

  const interpretation = data.choices?.[0]?.message.content;

  if (!interpretation) {
    throw new Error('No interpretation returned');
  }

  console.log('\n--- DreamVerse AI POC ---\n');
  console.log(`Model: ${model}`);
  console.log(`Duration: ${duration.toFixed(0)} ms`);
  console.log(`Total tokens: ${data.usage?.total_tokens ?? 'N/A'}`);

  console.log('\nDream interpretation:\n');
  console.log(interpretation);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Unknown error');

  process.exitCode = 1;
});
