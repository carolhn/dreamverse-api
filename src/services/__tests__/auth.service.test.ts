import type { User as SupabaseUser } from '@supabase/supabase-js';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  forgotPassword,
  getAuthenticatedUser,
  login,
  logout,
  refreshSession,
  register,
  resetPassword,
  syncUserProfile,
} from '../auth.service.js';

const mocks = vi.hoisted(() => ({
  auth: {
    signUp: vi.fn(),
    signInWithPassword: vi.fn(),
    refreshSession: vi.fn(),
    setSession: vi.fn(),
    signOut: vi.fn(),
    resetPasswordForEmail: vi.fn(),
    updateUser: vi.fn(),
    getUser: vi.fn(),
  },
  findOrCreate: vi.fn(),
  update: vi.fn(),
}));

vi.mock('../../config/supabase.js', () => ({
  createSupabase: () => ({
    auth: mocks.auth,
  }),
}));

vi.mock('../../models/index.js', () => ({
  User: {
    findOrCreate: mocks.findOrCreate,
  },
}));

const credentials = {
  email: 'user@example.com',
  password: 'TestPassword123!',
};

const registration = {
  ...credentials,
  firstName: 'Caroline',
  lastName: 'Nunes',
};

const tokens = {
  accessToken: 'test-access-token',
  refreshToken: 'test-refresh-token',
};

const session = {
  access_token: tokens.accessToken,
  refresh_token: tokens.refreshToken,
  expires_at: 1800000000,
};

const identity: SupabaseUser = {
  id: 'a5a0b1e2-1e3b-4e1b-8ad1-123456789012',
  aud: 'authenticated',
  email: credentials.email,
  email_confirmed_at: '2026-01-01T00:00:00Z',
  created_at: '2026-01-01T00:00:00Z',
  app_metadata: {},
  user_metadata: {
    first_name: 'Caroline',
    last_name: 'Nunes',
  },
};

const profile = {
  id: identity.id,
  email: credentials.email,
  firstName: 'Caroline',
  lastName: 'Nunes',
  avatarUrl: null,
};

beforeEach(() => {
  vi.resetAllMocks();

  mocks.findOrCreate.mockResolvedValue([{ ...profile, update: mocks.update }, true]);

  mocks.auth.setSession.mockResolvedValue({
    data: { session },
    error: null,
  });
});

describe('register', () => {
  it('should register a new user', async () => {
    mocks.auth.signUp.mockResolvedValue({ error: null });

    await register(registration);

    expect(mocks.auth.signUp).toHaveBeenCalledWith({
      ...credentials,
      options: {
        data: {
          first_name: 'Caroline',
          last_name: 'Nunes',
        },
      },
    });

    expect(mocks.findOrCreate).not.toHaveBeenCalled();
  });

  it('should support registration without a last name', async () => {
    mocks.auth.signUp.mockResolvedValue({ error: null });

    await register({
      ...registration,
      lastName: undefined,
    });

    expect(mocks.auth.signUp).toHaveBeenCalledWith({
      ...credentials,
      options: {
        data: {
          first_name: 'Caroline',
          last_name: null,
        },
      },
    });
  });

  it.each(['user_already_exists', 'email_exists'])(
    'should not disclose existing accounts: %s',
    async (code) => {
      mocks.auth.signUp.mockResolvedValue({
        error: { code, status: 400 },
      });

      await expect(register(registration)).resolves.toBeUndefined();
    },
  );

  it.each([
    [400, 400, 'REGISTRATION_FAILED'],
    [429, 429, 'AUTH_RATE_LIMIT'],
    [500, 503, 'AUTH_SERVICE_UNAVAILABLE'],
    [undefined, 503, 'AUTH_SERVICE_UNAVAILABLE'],
  ])('should handle registration error %s', async (status, statusCode, code) => {
    mocks.auth.signUp.mockResolvedValue({
      error: { status },
    });

    await expect(register(registration)).rejects.toMatchObject({
      statusCode,
      code,
    });
  });
});

describe('login', () => {
  it('should authenticate and return the user profile and session', async () => {
    mocks.auth.signInWithPassword.mockResolvedValue({
      data: { user: identity, session },
      error: null,
    });

    const result = await login(credentials);

    expect(result).toEqual({
      user: profile,
      session: {
        ...tokens,
        expiresAt: session.expires_at,
      },
    });

    expect(mocks.auth.signInWithPassword).toHaveBeenCalledWith(credentials);
  });

  it('should reject invalid credentials', async () => {
    mocks.auth.signInWithPassword.mockResolvedValue({
      error: { status: 400 },
    });

    await expect(login(credentials)).rejects.toMatchObject({
      statusCode: 401,
      code: 'AUTHENTICATION_FAILED',
    });
  });

  it.each([
    { user: null, session },
    { user: identity, session: null },
  ])('should reject an incomplete session', async (data) => {
    mocks.auth.signInWithPassword.mockResolvedValue({
      data,
      error: null,
    });

    await expect(login(credentials)).rejects.toMatchObject({
      code: 'INVALID_SESSION',
    });
  });
});

describe('syncUserProfile', () => {
  it('should associate the local profile with the authenticated identity', async () => {
    await expect(syncUserProfile(identity)).resolves.toEqual(profile);

    expect(mocks.findOrCreate).toHaveBeenCalledWith({
      where: { id: identity.id },
      defaults: profile,
    });
  });

  it.each([{ email: undefined }, { email_confirmed_at: undefined }])(
    'should reject an unverified email',
    async (values) => {
      await expect(syncUserProfile({ ...identity, ...values })).rejects.toMatchObject({
        statusCode: 403,
        code: 'EMAIL_NOT_VERIFIED',
      });

      expect(mocks.findOrCreate).not.toHaveBeenCalled();
    },
  );

  it.each([undefined, '', '   ', 'x'.repeat(101)])(
    'should reject an invalid first name',
    async (firstName) => {
      await expect(
        syncUserProfile({
          ...identity,
          user_metadata: {
            first_name: firstName,
          },
        }),
      ).rejects.toMatchObject({
        code: 'INVALID_USER_PROFILE',
      });
    },
  );

  it.each([undefined, '', 'x'.repeat(101)])(
    'should support missing or invalid optional last names',
    async (lastName) => {
      await syncUserProfile({
        ...identity,
        user_metadata: {
          first_name: 'Caroline',
          last_name: lastName,
        },
      });

      expect(mocks.findOrCreate).toHaveBeenCalledWith({
        where: { id: identity.id },
        defaults: {
          ...profile,
          lastName: null,
        },
      });
    },
  );

  it('should update a changed verified email', async () => {
    mocks.findOrCreate.mockResolvedValue([
      {
        ...profile,
        email: 'old@example.com',
        update: mocks.update,
      },
      false,
    ]);

    await syncUserProfile(identity);

    expect(mocks.update).toHaveBeenCalledWith({
      email: identity.email,
    });
  });
});

describe('refreshSession', () => {
  it('should refresh an authenticated session', async () => {
    mocks.auth.refreshSession.mockResolvedValue({
      data: { session },
      error: null,
    });

    await expect(refreshSession(tokens)).resolves.toEqual({
      session: {
        ...tokens,
        expiresAt: session.expires_at,
      },
    });

    expect(mocks.auth.refreshSession).toHaveBeenCalledWith({
      refresh_token: tokens.refreshToken,
    });
  });

  it('should reject an invalid refresh token', async () => {
    mocks.auth.refreshSession.mockResolvedValue({
      error: { status: 401 },
    });

    await expect(refreshSession(tokens)).rejects.toMatchObject({
      code: 'INVALID_SESSION',
    });
  });

  it('should reject a missing session', async () => {
    mocks.auth.refreshSession.mockResolvedValue({
      data: { session: null },
      error: null,
    });

    await expect(refreshSession(tokens)).rejects.toMatchObject({
      code: 'INVALID_SESSION',
    });
  });
});

describe('logout', () => {
  it('should terminate the current session', async () => {
    mocks.auth.signOut.mockResolvedValue({ error: null });

    await logout(tokens);

    expect(mocks.auth.setSession).toHaveBeenCalledWith({
      access_token: tokens.accessToken,
      refresh_token: tokens.refreshToken,
    });

    expect(mocks.auth.signOut).toHaveBeenCalledWith({
      scope: 'local',
    });
  });

  it('should reject an invalid session', async () => {
    mocks.auth.setSession.mockResolvedValue({
      error: { status: 401 },
    });

    await expect(logout(tokens)).rejects.toMatchObject({
      code: 'INVALID_SESSION',
    });

    expect(mocks.auth.signOut).not.toHaveBeenCalled();
  });

  it('should handle logout failures', async () => {
    mocks.auth.signOut.mockResolvedValue({
      error: { status: 400 },
    });

    await expect(logout(tokens)).rejects.toMatchObject({
      code: 'LOGOUT_FAILED',
    });
  });
});

describe('forgotPassword', () => {
  it('should request password recovery', async () => {
    mocks.auth.resetPasswordForEmail.mockResolvedValue({
      error: null,
    });

    await forgotPassword({ email: credentials.email });

    expect(mocks.auth.resetPasswordForEmail).toHaveBeenCalledWith(credentials.email);
  });

  it('should not disclose whether an account exists', async () => {
    mocks.auth.resetPasswordForEmail.mockResolvedValue({
      error: { status: 400 },
    });

    await expect(forgotPassword({ email: credentials.email })).resolves.toBeUndefined();
  });

  it.each([
    [429, 'AUTH_RATE_LIMIT'],
    [500, 'AUTH_SERVICE_UNAVAILABLE'],
    [undefined, 'AUTH_SERVICE_UNAVAILABLE'],
  ])('should handle recovery error %s', async (status, code) => {
    mocks.auth.resetPasswordForEmail.mockResolvedValue({
      error: { status },
    });

    await expect(forgotPassword({ email: credentials.email })).rejects.toMatchObject({ code });
  });
});

describe('resetPassword', () => {
  const input = {
    ...tokens,
    password: 'NewPassword123!',
  };

  it('should update the user password', async () => {
    mocks.auth.updateUser.mockResolvedValue({ error: null });

    await resetPassword(input);

    expect(mocks.auth.updateUser).toHaveBeenCalledWith({
      password: input.password,
    });
  });

  it('should reject an invalid recovery session', async () => {
    mocks.auth.setSession.mockResolvedValue({
      error: { status: 401 },
    });

    await expect(resetPassword(input)).rejects.toMatchObject({
      code: 'INVALID_SESSION',
    });

    expect(mocks.auth.updateUser).not.toHaveBeenCalled();
  });

  it('should reject a missing recovery session', async () => {
    mocks.auth.setSession.mockResolvedValue({
      data: { session: null },
      error: null,
    });

    await expect(resetPassword(input)).rejects.toMatchObject({
      code: 'INVALID_SESSION',
    });
  });

  it('should handle password update failures', async () => {
    mocks.auth.updateUser.mockResolvedValue({
      error: { status: 400 },
    });

    await expect(resetPassword(input)).rejects.toMatchObject({
      code: 'PASSWORD_RESET_FAILED',
    });
  });
});

describe('getAuthenticatedUser', () => {
  it('should return an authenticated identity', async () => {
    mocks.auth.getUser.mockResolvedValue({
      data: { user: identity },
      error: null,
    });

    await expect(getAuthenticatedUser(tokens.accessToken)).resolves.toEqual(identity);

    expect(mocks.auth.getUser).toHaveBeenCalledWith(tokens.accessToken);
  });

  it('should reject an invalid access token', async () => {
    mocks.auth.getUser.mockResolvedValue({
      error: { status: 401 },
    });

    await expect(getAuthenticatedUser(tokens.accessToken)).rejects.toMatchObject({
      code: 'INVALID_ACCESS_TOKEN',
    });
  });

  it('should reject a missing user', async () => {
    mocks.auth.getUser.mockResolvedValue({
      data: { user: null },
      error: null,
    });

    await expect(getAuthenticatedUser(tokens.accessToken)).rejects.toMatchObject({
      code: 'INVALID_ACCESS_TOKEN',
    });
  });

  it.each([{ email: undefined }, { email_confirmed_at: undefined }])(
    'should reject an unverified identity',
    async (values) => {
      mocks.auth.getUser.mockResolvedValue({
        data: {
          user: { ...identity, ...values },
        },
        error: null,
      });

      await expect(getAuthenticatedUser(tokens.accessToken)).rejects.toMatchObject({
        statusCode: 403,
        code: 'EMAIL_NOT_VERIFIED',
      });
    },
  );
});

describe('Google profile synchronization', () => {
  const avatarUrl = 'https://example.com/avatar.png';

  const googleIdentity: SupabaseUser = {
    ...identity,
    app_metadata: {
      provider: 'google',
      providers: ['google'],
    },
    user_metadata: {
      given_name: 'Caroline',
      family_name: 'Nunes',
      avatar_url: avatarUrl,
    },
  };

  it('should synchronize a Google user profile', async () => {
    const googleProfile = {
      ...profile,
      avatarUrl,
    };

    mocks.findOrCreate.mockResolvedValue([{ ...googleProfile, update: mocks.update }, true]);

    await expect(syncUserProfile(googleIdentity)).resolves.toEqual(googleProfile);

    expect(mocks.findOrCreate).toHaveBeenCalledWith({
      where: { id: googleIdentity.id },
      defaults: googleProfile,
    });

    expect(mocks.update).not.toHaveBeenCalled();
  });

  it.each(['full_name', 'name'])('should extract names from %s metadata', async (field) => {
    await syncUserProfile({
      ...googleIdentity,
      user_metadata: {
        [field]: 'Caroline Nunes',
        picture: avatarUrl,
      },
    });

    expect(mocks.findOrCreate).toHaveBeenCalledWith({
      where: { id: googleIdentity.id },
      defaults: {
        ...profile,
        avatarUrl,
      },
    });
  });

  it('should support Google users without profile metadata', async () => {
    await syncUserProfile({
      ...googleIdentity,
      user_metadata: {},
    });

    expect(mocks.findOrCreate).toHaveBeenCalledWith({
      where: { id: googleIdentity.id },
      defaults: {
        ...profile,
        firstName: 'Dreamer',
        lastName: null,
        avatarUrl: null,
      },
    });
  });

  it.each([
    undefined,
    null,
    123,
    'invalid-url',
    'http://example.com/avatar.png',
    'javascript:alert(1)',
    'https://user:password@example.com/avatar.png',
    `https://example.com/${'x'.repeat(2048)}`,
  ])('should reject an invalid avatar URL', async (value) => {
    await syncUserProfile({
      ...googleIdentity,
      user_metadata: {
        given_name: 'Caroline',
        family_name: 'Nunes',
        avatar_url: value,
      },
    });

    expect(mocks.findOrCreate).toHaveBeenCalledWith({
      where: { id: googleIdentity.id },
      defaults: {
        ...profile,
        avatarUrl: null,
      },
    });
  });

  it('should reuse an existing user with a linked Google identity', async () => {
    mocks.findOrCreate.mockResolvedValue([{ ...profile, update: mocks.update }, false]);

    const linkedIdentity: SupabaseUser = {
      ...identity,
      app_metadata: {
        provider: 'email',
        providers: ['email', 'google'],
      },
      identities: [
        {
          id: 'google-identity',
          identity_id: 'google-identity',
          user_id: identity.id,
          provider: 'google',
          identity_data: {
            full_name: 'Caroline Nunes',
            avatar_url: avatarUrl,
          },
        },
      ],
    };

    await syncUserProfile(linkedIdentity);

    expect(mocks.findOrCreate).toHaveBeenCalledWith({
      where: { id: identity.id },
      defaults: {
        ...profile,
        avatarUrl,
      },
    });

    expect(mocks.update).toHaveBeenCalledWith({
      avatarUrl,
    });
  });

  it('should preserve an existing profile avatar', async () => {
    const existingAvatar = 'https://example.com/existing.png';

    const existingProfile = {
      ...profile,
      avatarUrl: existingAvatar,
    };

    mocks.findOrCreate.mockResolvedValue([{ ...existingProfile, update: mocks.update }, false]);

    await expect(syncUserProfile(googleIdentity)).resolves.toEqual(existingProfile);

    expect(mocks.update).not.toHaveBeenCalled();
  });

  it('should reject an unverified Google identity', async () => {
    await expect(
      syncUserProfile({
        ...googleIdentity,
        email_confirmed_at: undefined,
      }),
    ).rejects.toMatchObject({
      statusCode: 403,
      code: 'EMAIL_NOT_VERIFIED',
    });

    expect(mocks.findOrCreate).not.toHaveBeenCalled();
  });
});
