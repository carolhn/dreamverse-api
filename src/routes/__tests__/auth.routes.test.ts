import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createAccountDeletionServiceMock,
  createTestApp as createApp,
} from '../../__tests__/helpers/app.js';
import { parseSecurityEnv } from '../../config/env.js';
import { createAccountDeletionController } from '../../controllers/account-deletion.controller.js';
import { getMe } from '../../controllers/auth.controller.js';
import { AppError } from '../../errors/app-error.js';
import { errorHandler } from '../../middlewares/error-handler.js';
import { registerSchema } from '../../schemas/auth.schemas.js';
import * as authService from '../../services/auth.service.js';
import type { User as SupabaseUser } from '@supabase/supabase-js';

vi.mock('../../services/auth.service.js', () => ({
  register: vi.fn(),
  login: vi.fn(),
  logout: vi.fn(),
  refreshSession: vi.fn(),
  forgotPassword: vi.fn(),
  resetPassword: vi.fn(),
  getAuthenticatedUser: vi.fn(),
  syncUserProfile: vi.fn(),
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
  ...tokens,
  expiresAt: 1800000000,
};

const profile = {
  id: 'a5a0b1e2-1e3b-4e1b-8ad1-123456789012',
  email: credentials.email,
  firstName: 'Caroline',
  lastName: 'Nunes',
  avatarUrl: null,
};

const identity: SupabaseUser = {
  id: profile.id,
  aud: 'authenticated',
  email: profile.email,
  email_confirmed_at: '2026-01-01T00:00:00Z',
  created_at: '2026-01-01T00:00:00Z',
  app_metadata: {},
  user_metadata: {
    first_name: profile.firstName,
    last_name: profile.lastName,
  },
};

beforeEach(() => {
  vi.resetAllMocks();
});

describe('Authentication routes', () => {
  describe('POST /auth/register', () => {
    it('should register a user', async () => {
      vi.mocked(authService.register).mockResolvedValue(undefined);

      const response = await request(
        createApp({ generate: vi.fn() }, { transcribe: vi.fn() }, (_req, _res, next) => next()),
      )
        .post('/auth/register')
        .send(registration);

      expect(response.status).toBe(202);

      expect(response.body).toEqual({
        message: 'If registration is successful, a confirmation email will be sent.',
      });

      expect(authService.register).toHaveBeenCalledWith(registration);
    });
  });

  describe('POST /auth/login', () => {
    it('should authenticate a user', async () => {
      vi.mocked(authService.login).mockResolvedValue({
        user: profile,
        session,
      });

      const response = await request(
        createApp({ generate: vi.fn() }, { transcribe: vi.fn() }, (_req, _res, next) => next()),
      )
        .post('/auth/login')
        .send(credentials);

      expect(response.status).toBe(200);

      expect(response.body).toEqual({
        user: profile,
        session,
      });

      expect(response.headers['cache-control']).toBe('no-store');

      expect(authService.login).toHaveBeenCalledWith(credentials);
    });

    it('should reject invalid credentials', async () => {
      vi.mocked(authService.login).mockRejectedValue(
        new AppError('Invalid credentials or unconfirmed email.', 401, 'AUTHENTICATION_FAILED'),
      );

      const response = await request(
        createApp({ generate: vi.fn() }, { transcribe: vi.fn() }, (_req, _res, next) => next()),
      )
        .post('/auth/login')
        .send(credentials);

      expect(response.status).toBe(401);

      expect(response.body.error.code).toBe('AUTHENTICATION_FAILED');
    });
  });

  describe('POST /auth/refresh', () => {
    it('should refresh the session', async () => {
      vi.mocked(authService.refreshSession).mockResolvedValue({
        session,
      });

      const input = {
        refreshToken: tokens.refreshToken,
      };

      const response = await request(
        createApp({ generate: vi.fn() }, { transcribe: vi.fn() }, (_req, _res, next) => next()),
      )
        .post('/auth/refresh')
        .send(input);

      expect(response.status).toBe(200);

      expect(response.body).toEqual({ session });

      expect(authService.refreshSession).toHaveBeenCalledWith(input);
    });
  });

  describe('POST /auth/logout', () => {
    it('should terminate the current session', async () => {
      vi.mocked(authService.logout).mockResolvedValue(undefined);

      const response = await request(
        createApp({ generate: vi.fn() }, { transcribe: vi.fn() }, (_req, _res, next) => next()),
      )
        .post('/auth/logout')
        .send(tokens);

      expect(response.status).toBe(204);

      expect(response.text).toBe('');

      expect(authService.logout).toHaveBeenCalledWith(tokens);
    });
  });

  describe('POST /auth/forgot-password', () => {
    it('should request password recovery', async () => {
      vi.mocked(authService.forgotPassword).mockResolvedValue(undefined);

      const input = {
        email: credentials.email,
      };

      const response = await request(
        createApp({ generate: vi.fn() }, { transcribe: vi.fn() }, (_req, _res, next) => next()),
      )
        .post('/auth/forgot-password')
        .send(input);

      expect(response.status).toBe(202);

      expect(response.body).toEqual({
        message: 'If the account exists, a password recovery email will be sent.',
      });

      expect(authService.forgotPassword).toHaveBeenCalledWith(input);
    });
  });

  describe('POST /auth/reset-password', () => {
    it('should reset the user password', async () => {
      vi.mocked(authService.resetPassword).mockResolvedValue(undefined);

      const input = {
        ...tokens,
        password: 'NewPassword123!',
      };

      const response = await request(
        createApp({ generate: vi.fn() }, { transcribe: vi.fn() }, (_req, _res, next) => next()),
      )
        .post('/auth/reset-password')
        .send(input);

      expect(response.status).toBe(204);

      expect(response.text).toBe('');

      expect(authService.resetPassword).toHaveBeenCalledWith(input);
    });
  });

  describe('GET /auth/me', () => {
    it('should return the authenticated user profile', async () => {
      vi.mocked(authService.getAuthenticatedUser).mockResolvedValue(identity);

      vi.mocked(authService.syncUserProfile).mockResolvedValue(profile);

      const response = await request(
        createApp({ generate: vi.fn() }, { transcribe: vi.fn() }, (_req, _res, next) => next()),
      )
        .get('/auth/me')
        .set('Authorization', `Bearer ${tokens.accessToken}`);

      expect(response.status).toBe(200);

      expect(response.body).toEqual(profile);

      expect(authService.syncUserProfile).toHaveBeenCalledWith(identity);
    });

    it('should reject unauthenticated requests', async () => {
      const response = await request(
        createApp({ generate: vi.fn() }, { transcribe: vi.fn() }, (_req, _res, next) => next()),
      ).get('/auth/me');

      expect(response.status).toBe(401);

      expect(response.body.error.code).toBe('UNAUTHORIZED');

      expect(authService.syncUserProfile).not.toHaveBeenCalled();
    });

    it('should reject invalid access tokens', async () => {
      vi.mocked(authService.getAuthenticatedUser).mockRejectedValue(
        new AppError('Invalid access token.', 401, 'INVALID_ACCESS_TOKEN'),
      );

      const response = await request(
        createApp({ generate: vi.fn() }, { transcribe: vi.fn() }, (_req, _res, next) => next()),
      )
        .get('/auth/me')
        .set('Authorization', 'Bearer invalid-token');

      expect(response.status).toBe(401);

      expect(response.body.error.code).toBe('INVALID_ACCESS_TOKEN');

      expect(authService.syncUserProfile).not.toHaveBeenCalled();
    });

    it('should require an authenticated identity in the controller', async () => {
      const app = express();

      app.get('/me', getMe);
      app.use(errorHandler);

      const response = await request(app).get('/me');

      expect(response.status).toBe(401);

      expect(response.body.error.code).toBe('UNAUTHORIZED');
    });
  });

  describe('DELETE /auth/me', () => {
    const accountDeletionService = createAccountDeletionServiceMock();

    function createDeletionApp(securityEnv?: Parameters<typeof createApp>[4]) {
      return createApp(
        { generate: vi.fn() },
        { transcribe: vi.fn() },
        (_req, _res, next) => next(),
        undefined,
        securityEnv,
        accountDeletionService,
      );
    }

    beforeEach(() => {
      vi.mocked(authService.getAuthenticatedUser).mockResolvedValue(identity);

      accountDeletionService.deleteAccount.mockResolvedValue(undefined);
    });

    it('should delete the authenticated user account', async () => {
      const response = await request(createDeletionApp())
        .delete('/auth/me')
        .set('Authorization', `Bearer ${tokens.accessToken}`);

      expect(response.status).toBe(204);

      expect(response.text).toBe('');

      expect(response.headers['cache-control']).toBe('no-store');

      expect(authService.getAuthenticatedUser).toHaveBeenCalledExactlyOnceWith(tokens.accessToken, {
        allowPendingDeletion: true,
      });

      expect(accountDeletionService.deleteAccount).toHaveBeenCalledExactlyOnceWith(identity.id);
    });

    it('should ignore client-provided account identifiers', async () => {
      const anotherUserId = '550e8400-e29b-41d4-a716-446655440001';

      const response = await request(createDeletionApp())
        .delete('/auth/me')
        .query({ userId: anotherUserId })
        .set('Authorization', `Bearer ${tokens.accessToken}`)
        .send({
          userId: anotherUserId,
          email: 'another-user@example.com',
        });

      expect(response.status).toBe(204);

      expect(accountDeletionService.deleteAccount).toHaveBeenCalledExactlyOnceWith(identity.id);

      expect(accountDeletionService.deleteAccount).not.toHaveBeenCalledWith(anotherUserId);
    });

    it('should reject unauthenticated account deletion requests', async () => {
      const response = await request(createDeletionApp()).delete('/auth/me');

      expect(response.status).toBe(401);

      expect(response.body.error.code).toBe('UNAUTHORIZED');

      expect(authService.getAuthenticatedUser).not.toHaveBeenCalled();

      expect(accountDeletionService.deleteAccount).not.toHaveBeenCalled();
    });

    it.each([
      [401, 'INVALID_ACCESS_TOKEN'],
      [403, 'EMAIL_NOT_VERIFIED'],
      [403, 'ACCOUNT_UNAVAILABLE'],
      [503, 'ACCOUNT_VERIFICATION_UNAVAILABLE'],
    ] as const)('should reject account deletion with HTTP %s - %s', async (statusCode, code) => {
      vi.mocked(authService.getAuthenticatedUser).mockRejectedValueOnce(
        new AppError('Authentication failed.', statusCode, code),
      );

      const response = await request(createDeletionApp())
        .delete('/auth/me')
        .set('Authorization', `Bearer ${tokens.accessToken}`);

      expect(response.status).toBe(statusCode);

      expect(response.body.error.code).toBe(code);

      expect(accountDeletionService.deleteAccount).not.toHaveBeenCalled();
    });

    it('should allow pending deletion without allowing regular account access', async () => {
      vi.mocked(authService.getAuthenticatedUser).mockImplementation(
        async (_accessToken, options) => {
          if (options?.allowPendingDeletion) {
            return identity;
          }

          throw new AppError('Account is unavailable.', 403, 'ACCOUNT_UNAVAILABLE');
        },
      );

      const app = createDeletionApp();

      const profileResponse = await request(app)
        .get('/auth/me')
        .set('Authorization', `Bearer ${tokens.accessToken}`);

      expect(profileResponse.status).toBe(403);

      expect(profileResponse.body.error.code).toBe('ACCOUNT_UNAVAILABLE');

      expect(authService.syncUserProfile).not.toHaveBeenCalled();

      const deletionResponse = await request(app)
        .delete('/auth/me')
        .set('Authorization', `Bearer ${tokens.accessToken}`);

      expect(deletionResponse.status).toBe(204);

      expect(accountDeletionService.deleteAccount).toHaveBeenCalledExactlyOnceWith(identity.id);
    });

    it('should return HTTP 503 when account deletion cannot be completed', async () => {
      accountDeletionService.deleteAccount.mockRejectedValueOnce(
        new AppError(
          'Account deletion could not be completed. Please try again later.',
          503,
          'ACCOUNT_DELETION_FAILED',
        ),
      );

      const response = await request(createDeletionApp())
        .delete('/auth/me')
        .set('Authorization', `Bearer ${tokens.accessToken}`);

      expect(response.status).toBe(503);

      expect(response.body.error.code).toBe('ACCOUNT_DELETION_FAILED');

      expect(response.headers['cache-control']).toBe('no-store');
    });

    it('should apply the authentication rate limit to account deletion', async () => {
      const securityEnv = parseSecurityEnv({
        CORS_ALLOWED_ORIGINS: 'http://localhost:3000',
        AUTH_RATE_LIMIT_MAX: '1',
      });

      const app = createDeletionApp(securityEnv);

      const firstResponse = await request(app)
        .delete('/auth/me')
        .set('Authorization', `Bearer ${tokens.accessToken}`);

      expect(firstResponse.status).toBe(204);

      const secondResponse = await request(app)
        .delete('/auth/me')
        .set('Authorization', `Bearer ${tokens.accessToken}`);

      expect(secondResponse.status).toBe(429);

      expect(secondResponse.body.error.code).toBe('AUTH_RATE_LIMIT_EXCEEDED');

      expect(accountDeletionService.deleteAccount).toHaveBeenCalledOnce();
    });

    it('should require an authenticated identity in the controller', async () => {
      const app = express();

      const controller = createAccountDeletionController(accountDeletionService);

      app.delete('/me', controller.deleteAccount);

      app.use(errorHandler);

      const response = await request(app).delete('/me');

      expect(response.status).toBe(401);

      expect(response.body.error.code).toBe('UNAUTHORIZED');

      expect(accountDeletionService.deleteAccount).not.toHaveBeenCalled();
    });
  });

  describe('Request validation', () => {
    it.each([
      '/auth/register',
      '/auth/login',
      '/auth/logout',
      '/auth/refresh',
      '/auth/forgot-password',
      '/auth/reset-password',
    ])('should reject an empty request body on %s', async (endpoint) => {
      const response = await request(
        createApp({ generate: vi.fn() }, { transcribe: vi.fn() }, (_req, _res, next) => next()),
      )
        .post(endpoint)
        .send({});

      expect(response.status).toBe(400);

      expect(response.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('should reject an invalid email address', async () => {
      const response = await request(
        createApp({ generate: vi.fn() }, { transcribe: vi.fn() }, (_req, _res, next) => next()),
      )
        .post('/auth/register')
        .send({
          ...registration,
          email: 'invalid-email',
        });

      expect(response.status).toBe(400);

      expect(authService.register).not.toHaveBeenCalled();
    });

    it('should reject a short password', async () => {
      const response = await request(
        createApp({ generate: vi.fn() }, { transcribe: vi.fn() }, (_req, _res, next) => next()),
      )
        .post('/auth/register')
        .send({
          ...registration,
          password: '123',
        });

      expect(response.status).toBe(400);

      expect(authService.register).not.toHaveBeenCalled();
    });

    it('should reject incorrect input types', async () => {
      const response = await request(
        createApp({ generate: vi.fn() }, { transcribe: vi.fn() }, (_req, _res, next) => next()),
      )
        .post('/auth/login')
        .send({
          ...credentials,
          password: 12345678,
        });

      expect(response.status).toBe(400);

      expect(authService.login).not.toHaveBeenCalled();
    });

    it('should handle unexpected validation errors', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});

      vi.spyOn(registerSchema, 'validateSync').mockImplementationOnce(() => {
        throw new Error('Unexpected validation error');
      });

      const response = await request(
        createApp({ generate: vi.fn() }, { transcribe: vi.fn() }, (_req, _res, next) => next()),
      )
        .post('/auth/register')
        .send(registration);

      expect(response.status).toBe(500);

      expect(response.body.error.code).toBe('INTERNAL_SERVER_ERROR');
    });
  });
});
