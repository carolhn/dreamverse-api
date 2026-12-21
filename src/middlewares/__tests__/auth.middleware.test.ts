import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppError } from '../../errors/app-error.js';
import { getAuthenticatedUser } from '../../services/auth.service.js';
import { authenticate, authenticateForAccountDeletion } from '../auth.middleware.js';
import { errorHandler } from '../error-handler.js';
import type { User as SupabaseUser } from '@supabase/supabase-js';

vi.mock('../../services/auth.service.js', () => ({
  getAuthenticatedUser: vi.fn(),
}));

const identity: SupabaseUser = {
  id: 'a5a0b1e2-1e3b-4e1b-8ad1-123456789012',
  aud: 'authenticated',
  email: 'user@example.com',
  email_confirmed_at: '2026-01-01T00:00:00Z',
  created_at: '2026-01-01T00:00:00Z',
  app_metadata: {},
  user_metadata: {
    first_name: 'Caroline',
  },
};

function createTestApp() {
  const app = express();

  app.get('/protected', authenticate, (req, res) => {
    res.status(200).json({
      userId: req.authUser?.id,
    });
  });

  app.delete('/account', authenticateForAccountDeletion, (req, res) => {
    res.status(200).json({
      userId: req.authUser?.id,
    });
  });

  app.use(errorHandler);

  return app;
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe('authenticate middleware', () => {
  it('should allow access with a valid token', async () => {
    vi.mocked(getAuthenticatedUser).mockResolvedValue(identity);

    const response = await request(createTestApp())
      .get('/protected')
      .set('Authorization', 'Bearer valid-token');

    expect(response.status).toBe(200);

    expect(response.body).toEqual({
      userId: identity.id,
    });

    expect(getAuthenticatedUser).toHaveBeenCalledWith('valid-token');
  });

  it('should reject requests without an authorization header', async () => {
    const response = await request(createTestApp()).get('/protected');

    expect(response.status).toBe(401);

    expect(response.body.error.code).toBe('UNAUTHORIZED');

    expect(getAuthenticatedUser).not.toHaveBeenCalled();
  });

  it.each(['Basic invalid-token', 'Bearer', 'invalid-token', 'Bearer token with spaces'])(
    'should reject malformed authorization header: %s',
    async (header) => {
      const response = await request(createTestApp())
        .get('/protected')
        .set('Authorization', header);

      expect(response.status).toBe(401);

      expect(response.body.error.code).toBe('UNAUTHORIZED');

      expect(getAuthenticatedUser).not.toHaveBeenCalled();
    },
  );

  it('should reject an invalid access token', async () => {
    vi.mocked(getAuthenticatedUser).mockRejectedValue(
      new AppError('Invalid or expired access token.', 401, 'INVALID_ACCESS_TOKEN'),
    );

    const response = await request(createTestApp())
      .get('/protected')
      .set('Authorization', 'Bearer invalid-token');

    expect(response.status).toBe(401);

    expect(response.body.error.code).toBe('INVALID_ACCESS_TOKEN');
  });

  it('should reject an unverified user', async () => {
    vi.mocked(getAuthenticatedUser).mockRejectedValue(
      new AppError('A verified email is required.', 403, 'EMAIL_NOT_VERIFIED'),
    );

    const response = await request(createTestApp())
      .get('/protected')
      .set('Authorization', 'Bearer unverified-token');

    expect(response.status).toBe(403);

    expect(response.body.error.code).toBe('EMAIL_NOT_VERIFIED');
  });

  it('should handle authentication provider failures', async () => {
    vi.mocked(getAuthenticatedUser).mockRejectedValue(
      new AppError(
        'Authentication service is temporarily unavailable.',
        503,
        'AUTH_SERVICE_UNAVAILABLE',
      ),
    );

    const response = await request(createTestApp())
      .get('/protected')
      .set('Authorization', 'Bearer valid-token');

    expect(response.status).toBe(503);

    expect(response.body.error.code).toBe('AUTH_SERVICE_UNAVAILABLE');
  });
});

describe('authenticateForAccountDeletion middleware', () => {
  it('should allow an authenticated user to request account deletion', async () => {
    vi.mocked(getAuthenticatedUser).mockResolvedValue(identity);

    const response = await request(createTestApp())
      .delete('/account')
      .set('Authorization', 'Bearer valid-token');

    expect(response.status).toBe(200);

    expect(response.body).toEqual({
      userId: identity.id,
    });

    expect(getAuthenticatedUser).toHaveBeenCalledExactlyOnceWith('valid-token', {
      allowPendingDeletion: true,
    });
  });

  it('should reject account deletion without an access token', async () => {
    const response = await request(createTestApp()).delete('/account');

    expect(response.status).toBe(401);

    expect(response.body.error.code).toBe('UNAUTHORIZED');

    expect(getAuthenticatedUser).not.toHaveBeenCalled();
  });

  it.each([
    [401, 'INVALID_ACCESS_TOKEN'],
    [403, 'EMAIL_NOT_VERIFIED'],
    [403, 'ACCOUNT_UNAVAILABLE'],
    [503, 'ACCOUNT_VERIFICATION_UNAVAILABLE'],
  ] as const)('should reject account deletion with error %s - %s', async (statusCode, code) => {
    vi.mocked(getAuthenticatedUser).mockRejectedValueOnce(
      new AppError('Authentication failed.', statusCode, code),
    );

    const response = await request(createTestApp())
      .delete('/account')
      .set('Authorization', 'Bearer test-token');

    expect(response.status).toBe(statusCode);

    expect(response.body.error.code).toBe(code);
  });

  it('should allow pending account deletion without allowing regular access', async () => {
    vi.mocked(getAuthenticatedUser).mockImplementation(async (_accessToken, options) => {
      if (options?.allowPendingDeletion) {
        return identity;
      }

      throw new AppError('Account is unavailable.', 403, 'ACCOUNT_UNAVAILABLE');
    });

    const app = createTestApp();

    const protectedResponse = await request(app)
      .get('/protected')
      .set('Authorization', 'Bearer valid-token');

    expect(protectedResponse.status).toBe(403);
    expect(protectedResponse.body.error.code).toBe('ACCOUNT_UNAVAILABLE');

    const deletionResponse = await request(app)
      .delete('/account')
      .set('Authorization', 'Bearer valid-token');

    expect(deletionResponse.status).toBe(200);
    expect(deletionResponse.body.userId).toBe(identity.id);
  });
});
