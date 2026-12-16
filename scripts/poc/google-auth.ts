import 'dotenv/config';

import { createClient } from '@supabase/supabase-js';
import express from 'express';

import { parseSupabaseEnv } from '../../src/config/env.js';

const env = parseSupabaseEnv(process.env);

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

    const response = await fetch('http://localhost:3333/auth/me', {
      headers: {
        Authorization: `Bearer ${data.session.access_token}`,
      },
    });

    if (!response.ok) {
      throw new Error('Profile synchronization failed.');
    }

    const profile = (await response.json()) as { id: string };

    if (profile.id !== data.user?.id) {
      throw new Error('User identity mismatch.');
    }

    console.log('Google authentication successful.');
    console.log('User profile synchronized successfully.');
    console.log('User UUID matches:', true);

    res.send('Authentication successful. You may close this page.');
  } catch {
    console.error('Google authentication failed.');

    res.status(500).send('Authentication failed.');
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
  console.error('Failed to start Google authentication POC.');

  process.exitCode = 1;
});
