import type { AuthError, Session, User as SupabaseUser } from '@supabase/supabase-js';

import { createSupabase } from '../../config/supabase.js';
import { User } from '../../database/models/index.js';
import { AppError } from '../../shared/errors/app-error.js';

import type {
  ForgotPasswordInput,
  LoginInput,
  LogoutInput,
  RefreshSessionInput,
  RegisterInput,
  ResetPasswordInput,
} from './auth.schemas.js';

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

export async function syncUserProfile(identity: SupabaseUser) {
  const email = identity.email;

  if (!email || !identity.email_confirmed_at) {
    throw new AppError('A verified email is required.', 403, 'EMAIL_NOT_VERIFIED');
  }

  const firstName: unknown = identity.user_metadata.first_name;
  const lastName: unknown = identity.user_metadata.last_name;

  if (typeof firstName !== 'string' || !firstName.trim() || firstName.trim().length > 100) {
    throw new AppError('Invalid user profile.', 422, 'INVALID_USER_PROFILE');
  }

  const [user] = await User.findOrCreate({
    where: {
      id: identity.id,
    },
    defaults: {
      id: identity.id,
      email,
      firstName: firstName.trim(),
      lastName:
        typeof lastName === 'string' && lastName.trim().length <= 100
          ? lastName.trim() || null
          : null,
      avatarUrl: null,
    },
  });

  if (user.email !== email) {
    await user.update({ email });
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
