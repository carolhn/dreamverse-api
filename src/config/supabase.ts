import { createClient } from '@supabase/supabase-js';
import { parseSupabaseEnv } from './env.js';
import type { StorageEnv } from './env.js';

export function createSupabase(environment: NodeJS.ProcessEnv) {
  const env = parseSupabaseEnv(environment);

  return createClient(env.SUPABASE_URL, env.SUPABASE_PUBLISHABLE_KEY, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
}

export function createSupabaseAdmin(env: StorageEnv) {
  return createClient(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
}
