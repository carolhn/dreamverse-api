import { createClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';

import { createSupabase } from '../supabase.js';

vi.mock('@supabase/supabase-js', () => ({
  createClient: vi.fn(),
}));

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
