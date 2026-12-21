import 'dotenv/config';

import { createClient } from '@supabase/supabase-js';
import express from 'express';
import { mkdir, writeFile } from 'node:fs/promises';
import { parseSupabaseEnv } from '../../src/config/env.js';

const env = parseSupabaseEnv(process.env);

const apiUrl = 'http://localhost:3333';

const redirectTo = 'http://127.0.0.1:3000/auth/callback';

const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    flowType: 'pkce',
    autoRefreshToken: false,
    persistSession: false,
    detectSessionInUrl: false,
  },
});

const app = express();

async function testDreamImages(accessToken: string) {
  const headers = {
    Authorization: `Bearer ${accessToken}`,
    'Content-Type': 'application/json',
  };

  const content =
    'Sonhei que estava caindo de uma montanha, com um céu roxo cheio de estrelas, e minha mãe me segurou.';

  const history = [
    {
      role: 'user',
      content: 'Minha mãe estava usando um vestido azul.',
    },
  ];

  let draftId: string | undefined;
  let dreamId: string | undefined;

  async function apiRequest(method: string, path: string, expectedStatus: number, body?: unknown) {
    const response = await fetch(`${apiUrl}${path}`, {
      method,
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(90_000),
    });

    console.log(`${method} ${path}: HTTP ${response.status}`);

    if (response.status !== expectedStatus) {
      const result: unknown = await response.json().catch(() => null);

      console.error('Unexpected response:', result);

      throw new Error(`Expected HTTP ${expectedStatus}, received ${response.status}.`);
    }

    return response;
  }

  try {
    console.log('\n--- DreamVerse Dream Image POC ---\n');

    // 1. Generate a temporary image.

    const generationResponse = await apiRequest('POST', '/dreams/images/generate', 201, {
      content,
      history,
    });

    const draft = (await generationResponse.json()) as {
      id: string;
      mimeType: string;
      expiresAt: string;
    };

    draftId = draft.id;

    console.log('Draft ID:', draftId);
    console.log('MIME type:', draft.mimeType);
    console.log('Expires at:', draft.expiresAt);

    // 2. Retrieve the temporary image.

    const previewResponse = await apiRequest('GET', `/dreams/images/drafts/${draftId}`, 200);

    const previewBuffer = Buffer.from(await previewResponse.arrayBuffer());

    if (previewBuffer.length === 0) {
      throw new Error('The generated image is empty.');
    }

    const extension = draft.mimeType === 'image/png' ? 'png' : 'jpg';

    await mkdir('scripts/poc/output', {
      recursive: true,
    });

    const outputPath = `scripts/poc/output/dream-image-${draftId}.${extension}`;

    await writeFile(outputPath, previewBuffer);

    console.log('Image size:', previewBuffer.length, 'bytes');
    console.log('Image saved locally:', outputPath);

    // 3. Save the dream in the Dream Box.

    const dreamResponse = await apiRequest('POST', '/dreams', 201, {
      content,
      source: 'text',
      result: {
        title: 'Queda sob um céu estrelado',
        interpretation: {
          summary:
            'A queda pode simbolizar vulnerabilidade, enquanto o apoio materno pode representar segurança e acolhimento.',
          emotions: ['Medo', 'Segurança', 'Alívio'],
          followUpQuestion: 'Como você se sentiu ao ser segurada?',
        },
      },
      history,
    });

    const dream = (await dreamResponse.json()) as {
      id: string;
    };

    dreamId = dream.id;

    console.log('Saved dream ID:', dreamId);

    // 4. Persist the generated image.

    const imageResponse = await apiRequest('POST', `/dreams/${dreamId}/images`, 201, {
      draftId,
    });

    const savedImage = (await imageResponse.json()) as {
      id: string;
      dreamId: string;
      mimeType: string;
    };

    console.log('Saved image ID:', savedImage.id);

    if (savedImage.id !== draftId || savedImage.dreamId !== dreamId) {
      throw new Error('Unexpected image association.');
    }

    // 5. List the images associated with the dream.

    const listResponse = await apiRequest('GET', `/dreams/${dreamId}/images`, 200);

    const result = (await listResponse.json()) as {
      images: Array<{ id: string }>;
    };

    const imageFound = result.images.some((image) => image.id === savedImage.id);

    if (!imageFound) {
      throw new Error('Saved image was not found.');
    }

    console.log('Saved image found:', imageFound);

    // 6. Retrieve the persisted image.

    const downloadResponse = await apiRequest(
      'GET',
      `/dreams/${dreamId}/images/${savedImage.id}`,
      200,
    );

    const downloadedBuffer = Buffer.from(await downloadResponse.arrayBuffer());

    const imagesMatch = previewBuffer.equals(downloadedBuffer);

    if (!imagesMatch) {
      throw new Error('Downloaded image does not match.');
    }

    console.log('Image content matches:', imagesMatch);

    // 7. Verify that the temporary draft was removed.

    await apiRequest('GET', `/dreams/images/drafts/${draftId}`, 404);

    console.log('Temporary draft removed successfully.');

    // 8. Delete the dream and its associated image.

    const savedDreamId = dreamId;

    await apiRequest('DELETE', `/dreams/${savedDreamId}`, 204);

    dreamId = undefined;

    // 9. Verify that the image is no longer accessible.

    await apiRequest('GET', `/dreams/${savedDreamId}/images/${savedImage.id}`, 404);

    await apiRequest('GET', `/dreams/${savedDreamId}`, 404);

    console.log('\nDream image flow completed successfully.');
  } finally {
    // Clean up test resources if an operation fails.

    if (dreamId) {
      try {
        await apiRequest('DELETE', `/dreams/${dreamId}`, 204);
      } catch {
        console.error('Failed to clean up the test dream.');
      }
    }

    if (draftId) {
      try {
        await apiRequest('DELETE', `/dreams/images/drafts/${draftId}`, 204);
      } catch {
        console.error('Failed to clean up the image draft.');
      }
    }
  }
}

app.get('/auth/callback', async (req, res) => {
  res.set('Cache-Control', 'no-store');

  const code = req.query.code;

  if (typeof code !== 'string') {
    res.status(400).send('Invalid authorization code.');
    return;
  }

  try {
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);

    if (error || !data.session) {
      throw new Error('Authentication failed.');
    }

    const response = await fetch(`${apiUrl}/auth/me`, {
      headers: {
        Authorization: `Bearer ${data.session.access_token}`,
      },
    });

    if (!response.ok) {
      throw new Error('Profile synchronization failed.');
    }

    const profile = (await response.json()) as {
      id: string;
    };

    if (profile.id !== data.user?.id) {
      throw new Error('User identity mismatch.');
    }

    console.log('Google authentication successful.');
    console.log('User profile synchronized successfully.');
    console.log('User UUID matches:', true);

    await testDreamImages(data.session.access_token);

    res.send('Dream image flow completed successfully. You may close this page.');
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Unexpected POC failure.');

    res.status(500).send('Dream image flow failed.');
  }
});

async function main() {
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo,
      skipBrowserRedirect: true,
    },
  });

  if (error || !data.url) {
    throw new Error('Unable to initialize Google authentication.');
  }

  app.listen(3000, '127.0.0.1', () => {
    console.log('Open the following URL in your browser:');
    console.log(data.url);
  });
}

main().catch(() => {
  console.error('Failed to start DreamVerse image POC.');

  process.exitCode = 1;
});
