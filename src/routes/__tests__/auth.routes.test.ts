import type { User as SupabaseUser } from '@supabase/supabase-js';
import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestApp as createApp } from '../../__tests__/helpers/app.js';
import { getMe } from '../../controllers/auth.controller.js';
import { AppError } from '../../errors/app-error.js';
import { errorHandler } from '../../middlewares/error-handler.js';
import { registerSchema } from '../../schemas/auth.schemas.js';
import * as authService from '../../services/auth.service.js';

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
