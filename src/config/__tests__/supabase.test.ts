import { createClient } from '@supabase/supabase-js';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { StorageEnv } from '../env.js';
import { createSupabase, createSupabaseAdmin } from '../supabase.js';

vi.mock('@supabase/supabase-js', () => ({
  createClient: vi.fn(),
}));

beforeEach(() => {
  vi.clearAllMocks();
});

describe('createSupabase', () => {
  const environment = {
    SUPABASE_URL: 'https://example.supabase.co',
    SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test_key',
  };

  it('should configure the Supabase client', () => {
    createSupabase(environment);

    expect(createClient).toHaveBeenCalledOnce();

    expect(createClient).toHaveBeenCalledWith(
      environment.SUPABASE_URL,
      environment.SUPABASE_PUBLISHABLE_KEY,
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
          detectSessionInUrl: false,
        },
      },
    );
  });

  it('should reject an invalid Supabase configuration', () => {
    expect(() => createSupabase({})).toThrow();

    expect(createClient).not.toHaveBeenCalled();
  });
});

describe('createSupabaseAdmin', () => {
  const environment: StorageEnv = {
    SUPABASE_URL: 'https://example.supabase.co',
    SUPABASE_SECRET_KEY: 'sb_secret_test_key',
    SUPABASE_STORAGE_BUCKET: 'dreamverse-images',
  };

  it('should configure the Supabase admin client', () => {
    createSupabaseAdmin(environment);

    expect(createClient).toHaveBeenCalledOnce();

    expect(createClient).toHaveBeenCalledWith(
      environment.SUPABASE_URL,
      environment.SUPABASE_SECRET_KEY,
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
          detectSessionInUrl: false,
        },
      },
    );
  });
});
