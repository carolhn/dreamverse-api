import 'dotenv/config';

import { GoogleGenAI } from '@google/genai';

const apiKey = process.env.GEMINI_API_KEY;
const model = 'gemini-3.1-flash-lite';

if (!apiKey) {
  throw new Error('GEMINI_API_KEY is not configured');
}

const ai = new GoogleGenAI({ apiKey });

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

async function main() {
  const startedAt = performance.now();

  const response = await ai.models.generateContent({
    model,
    contents: prompt,
    config: {
      maxOutputTokens: 1024,
    },
  });

  const duration = performance.now() - startedAt;

  console.log('\n--- DreamVerse AI POC ---\n');
  console.log(`Model: ${model}`);
  console.log(`Duration: ${duration.toFixed(0)} ms`);
  console.log(`Total tokens: ${response.usageMetadata?.totalTokenCount ?? 'N/A'}`);
  console.log('\nDream interpretation:\n');
  console.log(response.text ?? 'No text returned');
}

main().catch((error: unknown) => {
  const status =
    typeof error === 'object' && error !== null && 'status' in error ? error.status : 'Unknown';

  console.error('Gemini API request failed. Status:', status);
  process.exitCode = 1;
});
