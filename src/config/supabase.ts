import { createClient } from '@supabase/supabase-js';
import { parseSupabaseEnv } from './env.js';
import type { StorageEnv } from './env.js';

const SUPABASE_OPTIONS = {
  auth: {
    autoRefreshToken: false,
    persistSession: false,
    detectSessionInUrl: false,
  },
};

export function createSupabase(environment: NodeJS.ProcessEnv) {
  const env = parseSupabaseEnv(environment);

  return createClient(env.SUPABASE_URL, env.SUPABASE_PUBLISHABLE_KEY, SUPABASE_OPTIONS);
}

export function createSupabaseAdmin(env: StorageEnv) {
  return createClient(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY, SUPABASE_OPTIONS);
}
