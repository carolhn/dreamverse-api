import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppError } from '../../errors/app-error.js';
import { assertAccountWritable } from '../account-lock.service.js';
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
import type { User as SupabaseUser } from '@supabase/supabase-js';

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
  database: {
    transaction: vi.fn(),
  },
  findAccountDeletion: vi.fn(),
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
    sequelize: mocks.database,
    findOrCreate: mocks.findOrCreate,
  },
  AccountDeletion: {
    findByPk: mocks.findAccountDeletion,
  },
}));

vi.mock('../account-lock.service.js', () => ({
  assertAccountWritable: vi.fn(),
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

const session = {
  access_token: tokens.accessToken,
  refresh_token: tokens.refreshToken,
  expires_at: 1800000000,
  user: identity,
};

const profile = {
  id: identity.id,
  email: credentials.email,
  firstName: 'Caroline',
  lastName: 'Nunes',
  avatarUrl: null,
};

const transaction = {};

beforeEach(() => {
  vi.resetAllMocks();
  mocks.database.transaction.mockImplementation(
    async (callback: (currentTransaction: typeof transaction) => Promise<unknown>) =>
      callback(transaction),
  );
  vi.mocked(assertAccountWritable).mockResolvedValue(undefined);

  mocks.findAccountDeletion.mockResolvedValue(null);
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
      transaction,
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
        transaction,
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

    expect(mocks.update).toHaveBeenCalledWith(
      {
        email: identity.email,
      },
      {
        transaction,
      },
    );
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
      transaction,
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
      transaction,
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
      transaction,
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
      transaction,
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
      transaction,
    });

    expect(mocks.update).toHaveBeenCalledWith(
      {
        avatarUrl,
      },
      {
        transaction,
      },
    );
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

describe('Account deletion access control', () => {
  describe('Authenticated access', () => {
    it.each([
      ['pending', null],
      ['completed', new Date()],
    ] as const)(
      'should reject access when account deletion is %s',
      async (_status, completedAt) => {
        mocks.auth.getUser.mockResolvedValue({
          data: { user: identity },
          error: null,
        });

        mocks.findAccountDeletion.mockResolvedValue({
          completedAt,
        });

        await expect(getAuthenticatedUser(tokens.accessToken)).rejects.toMatchObject({
          statusCode: 403,
          code: 'ACCOUNT_UNAVAILABLE',
        });

        expect(mocks.findAccountDeletion).toHaveBeenCalledWith(identity.id, {
          attributes: ['completedAt'],
        });
      },
    );

    it('should allow an authenticated user to resume pending account deletion', async () => {
      mocks.auth.getUser.mockResolvedValue({
        data: { user: identity },
        error: null,
      });

      mocks.findAccountDeletion.mockResolvedValue({
        completedAt: null,
      });

      await expect(
        getAuthenticatedUser(tokens.accessToken, {
          allowPendingDeletion: true,
        }),
      ).resolves.toEqual(identity);
    });

    it('should reject access when account deletion is already completed', async () => {
      mocks.auth.getUser.mockResolvedValue({
        data: { user: identity },
        error: null,
      });

      mocks.findAccountDeletion.mockResolvedValue({
        completedAt: new Date(),
      });

      await expect(
        getAuthenticatedUser(tokens.accessToken, {
          allowPendingDeletion: true,
        }),
      ).rejects.toMatchObject({
        statusCode: 403,
        code: 'ACCOUNT_UNAVAILABLE',
      });
    });

    it('should reject access when account verification fails', async () => {
      mocks.auth.getUser.mockResolvedValue({
        data: { user: identity },
        error: null,
      });

      mocks.findAccountDeletion.mockRejectedValue(new Error('Database unavailable'));

      await expect(getAuthenticatedUser(tokens.accessToken)).rejects.toMatchObject({
        statusCode: 503,
        code: 'ACCOUNT_VERIFICATION_UNAVAILABLE',
      });
    });
  });

  describe('Profile synchronization', () => {
    it('should prevent profile recreation during account deletion', async () => {
      mocks.findAccountDeletion.mockResolvedValue({
        completedAt: null,
      });

      await expect(syncUserProfile(identity)).rejects.toMatchObject({
        statusCode: 403,
        code: 'ACCOUNT_UNAVAILABLE',
      });

      expect(mocks.findOrCreate).not.toHaveBeenCalled();

      expect(mocks.update).not.toHaveBeenCalled();
    });
  });

  describe('Login', () => {
    it('should reject login during account deletion', async () => {
      mocks.auth.signInWithPassword.mockResolvedValue({
        data: {
          user: identity,
          session,
        },
        error: null,
      });

      mocks.findAccountDeletion.mockResolvedValue({
        completedAt: null,
      });

      await expect(login(credentials)).rejects.toMatchObject({
        statusCode: 403,
        code: 'ACCOUNT_UNAVAILABLE',
      });

      expect(mocks.findOrCreate).not.toHaveBeenCalled();
    });
  });

  describe('Session refresh', () => {
    it('should reject session refresh during account deletion', async () => {
      mocks.auth.refreshSession.mockResolvedValue({
        data: { session },
        error: null,
      });

      mocks.findAccountDeletion.mockResolvedValue({
        completedAt: null,
      });

      await expect(refreshSession(tokens)).rejects.toMatchObject({
        statusCode: 403,
        code: 'ACCOUNT_UNAVAILABLE',
      });
    });
  });

  describe('Password reset', () => {
    it('should prevent password reset during account deletion', async () => {
      mocks.findAccountDeletion.mockResolvedValue({
        completedAt: null,
      });

      await expect(
        resetPassword({
          ...tokens,
          password: 'NewPassword123!',
        }),
      ).rejects.toMatchObject({
        statusCode: 403,
        code: 'ACCOUNT_UNAVAILABLE',
      });

      expect(mocks.auth.updateUser).not.toHaveBeenCalled();
    });
  });
});

describe('Concurrent account operations', () => {
  it('should acquire the account lock before synchronizing the profile', async () => {
    await expect(syncUserProfile(identity)).resolves.toEqual(profile);

    expect(mocks.database.transaction).toHaveBeenCalledTimes(1);

    expect(assertAccountWritable).toHaveBeenCalledExactlyOnceWith(identity.id, transaction);

    expect(assertAccountWritable).toHaveBeenCalledBefore(mocks.findOrCreate);
  });

  it('should prevent profile synchronization when account deletion starts concurrently', async () => {
    vi.mocked(assertAccountWritable).mockRejectedValueOnce(
      new AppError('Account is unavailable.', 403, 'ACCOUNT_UNAVAILABLE'),
    );

    await expect(syncUserProfile(identity)).rejects.toMatchObject({
      statusCode: 403,
      code: 'ACCOUNT_UNAVAILABLE',
    });

    expect(mocks.findOrCreate).not.toHaveBeenCalled();
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it('should prevent profile synchronization when the account lock fails', async () => {
    vi.mocked(assertAccountWritable).mockRejectedValueOnce(
      new AppError(
        'Account verification is temporarily unavailable.',
        503,
        'ACCOUNT_VERIFICATION_UNAVAILABLE',
      ),
    );

    await expect(syncUserProfile(identity)).rejects.toMatchObject({
      statusCode: 503,
      code: 'ACCOUNT_VERIFICATION_UNAVAILABLE',
    });

    expect(mocks.findOrCreate).not.toHaveBeenCalled();
    expect(mocks.update).not.toHaveBeenCalled();
  });
});
