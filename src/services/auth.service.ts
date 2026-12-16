import type { AuthError, Session, User as SupabaseUser } from '@supabase/supabase-js';

import { createSupabase } from '../config/supabase.js';
import { AppError } from '../errors/app-error.js';
import { User } from '../models/index.js';

import type {
  ForgotPasswordInput,
  LoginInput,
  LogoutInput,
  RefreshSessionInput,
  RegisterInput,
  ResetPasswordInput,
} from '../schemas/auth.schemas.js';

function handleAuthError(
  error: AuthError,
  message: string,
  statusCode: number,
  code: string,
): never {
  if (error.status === 429) {
    throw new AppError(
      'Too many authentication requests. Please try again later.',
      429,
      'AUTH_RATE_LIMIT',
    );
  }

  if (!error.status || error.status >= 500) {
    throw new AppError(
      'Authentication service is temporarily unavailable.',
      503,
      'AUTH_SERVICE_UNAVAILABLE',
    );
  }

  throw new AppError(message, statusCode, code);
}

export async function register(input: RegisterInput): Promise<void> {
  const supabase = createSupabase(process.env);

  const { error } = await supabase.auth.signUp({
    email: input.email,
    password: input.password,
    options: {
      data: {
        first_name: input.firstName,
        last_name: input.lastName ?? null,
      },
    },
  });

  if (error) {
    if (error.code === 'user_already_exists' || error.code === 'email_exists') {
      return;
    }

    handleAuthError(error, 'Unable to register user.', 400, 'REGISTRATION_FAILED');
  }
}

export async function login(input: LoginInput) {
  const supabase = createSupabase(process.env);

  const { data, error } = await supabase.auth.signInWithPassword({
    email: input.email,
    password: input.password,
  });

  if (error) {
    handleAuthError(
      error,
      'Invalid credentials or unconfirmed email.',
      401,
      'AUTHENTICATION_FAILED',
    );
  }

  if (!data.user || !data.session) {
    throw new AppError('Unable to establish user session.', 401, 'INVALID_SESSION');
  }

  const user = await syncUserProfile(data.user);

  return {
    user,
    session: formatSession(data.session),
  };
}

function readName(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }

  const name = value.trim();

  return name && name.length <= 100 ? name : null;
}

function readAvatarUrl(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 2048) {
    return null;
  }

  try {
    const url = new URL(value);

    return url.protocol === 'https:' && !url.username && !url.password ? url.toString() : null;
  } catch {
    return null;
  }
}

export async function syncUserProfile(identity: SupabaseUser) {
  const email = identity.email;

  if (!email || !identity.email_confirmed_at) {
    throw new AppError('A verified email is required.', 403, 'EMAIL_NOT_VERIFIED');
  }

  const metadata = identity.user_metadata;

  const googleIdentity = identity.identities?.find((item) => item.provider === 'google');

  const isGoogle = Boolean(googleIdentity) || identity.app_metadata.provider === 'google';

  let firstName = readName(metadata.first_name);
  let lastName = readName(metadata.last_name);
  let avatarUrl: string | null = null;

  if (isGoogle) {
    const googleMetadata = googleIdentity?.identity_data ?? metadata;

    const fullName = readName(googleMetadata.full_name) ?? readName(googleMetadata.name);

    const [givenName, ...familyNames] = fullName?.split(/\s+/) ?? [];

    firstName ??= readName(googleMetadata.given_name) ?? readName(givenName) ?? 'Dreamer';

    lastName ??= readName(googleMetadata.family_name) ?? readName(familyNames.join(' '));

    avatarUrl = readAvatarUrl(googleMetadata.avatar_url) ?? readAvatarUrl(googleMetadata.picture);
  }

  if (!firstName) {
    throw new AppError('Invalid user profile.', 422, 'INVALID_USER_PROFILE');
  }

  const [user] = await User.findOrCreate({
    where: {
      id: identity.id,
    },
    defaults: {
      id: identity.id,
      email,
      firstName,
      lastName,
      avatarUrl,
    },
  });

  const updates: {
    email?: string;
    avatarUrl?: string;
  } = {};

  if (user.email !== email) {
    updates.email = email;
  }

  if (!user.avatarUrl && avatarUrl) {
    updates.avatarUrl = avatarUrl;
  }

  if (Object.keys(updates).length > 0) {
    await user.update(updates);
  }

  return {
    id: user.id,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    avatarUrl: user.avatarUrl,
  };
}

function formatSession(session: Session) {
  return {
    accessToken: session.access_token,
    refreshToken: session.refresh_token,
    expiresAt: session.expires_at,
  };
}

export async function refreshSession(input: RefreshSessionInput) {
  const supabase = createSupabase(process.env);

  const { data, error } = await supabase.auth.refreshSession({
    refresh_token: input.refreshToken,
  });

  if (error) {
    handleAuthError(error, 'Invalid or expired session.', 401, 'INVALID_SESSION');
  }

  if (!data.session) {
    throw new AppError('Unable to refresh session.', 401, 'INVALID_SESSION');
  }

  return {
    session: formatSession(data.session),
  };
}

export async function logout(input: LogoutInput): Promise<void> {
  const supabase = createSupabase(process.env);

  const { error: sessionError } = await supabase.auth.setSession({
    access_token: input.accessToken,
    refresh_token: input.refreshToken,
  });

  if (sessionError) {
    handleAuthError(sessionError, 'Invalid session.', 401, 'INVALID_SESSION');
  }

  const { error } = await supabase.auth.signOut({
    scope: 'local',
  });

  if (error) {
    handleAuthError(error, 'Unable to sign out.', 400, 'LOGOUT_FAILED');
  }
}

export async function forgotPassword(input: ForgotPasswordInput): Promise<void> {
  const supabase = createSupabase(process.env);

  const { error } = await supabase.auth.resetPasswordForEmail(input.email);

  if (error && (!error.status || error.status === 429 || error.status >= 500)) {
    handleAuthError(error, 'Unable to request password recovery.', 400, 'PASSWORD_RECOVERY_FAILED');
  }
}

export async function resetPassword(input: ResetPasswordInput): Promise<void> {
  const supabase = createSupabase(process.env);

  const { data, error: sessionError } = await supabase.auth.setSession({
    access_token: input.accessToken,
    refresh_token: input.refreshToken,
  });

  if (sessionError) {
    handleAuthError(sessionError, 'Invalid or expired session.', 401, 'INVALID_SESSION');
  }

  if (!data.session) {
    throw new AppError('Invalid recovery session.', 401, 'INVALID_SESSION');
  }

  const { error } = await supabase.auth.updateUser({
    password: input.password,
  });

  if (error) {
    handleAuthError(error, 'Unable to reset password.', 400, 'PASSWORD_RESET_FAILED');
  }
}

export async function getAuthenticatedUser(accessToken: string): Promise<SupabaseUser> {
  const supabase = createSupabase(process.env);

  const { data, error } = await supabase.auth.getUser(accessToken);

  if (error) {
    handleAuthError(error, 'Invalid or expired access token.', 401, 'INVALID_ACCESS_TOKEN');
  }

  if (!data.user) {
    throw new AppError('Invalid access token.', 401, 'INVALID_ACCESS_TOKEN');
  }

  if (!data.user.email || !data.user.email_confirmed_at) {
    throw new AppError('A verified email is required.', 403, 'EMAIL_NOT_VERIFIED');
  }

  return data.user;
}
