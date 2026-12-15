import { createClient } from '@supabase/supabase-js';

import { parseSupabaseEnv } from './env.js';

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
