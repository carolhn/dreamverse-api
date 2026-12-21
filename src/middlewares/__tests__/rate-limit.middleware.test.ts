import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { parseSecurityEnv } from '../../config/env.js';
import { errorHandler } from '../error-handler.js';
import { createAiRateLimit, createAuthRateLimit } from '../rate-limit.middleware.js';
import type { User as SupabaseUser } from '@supabase/supabase-js';

describe('Rate Limit Middleware', () => {
  const env = parseSecurityEnv({
    CORS_ALLOWED_ORIGINS: 'http://localhost:3000',
    AUTH_RATE_LIMIT_WINDOW_MS: '60000',
    AUTH_RATE_LIMIT_MAX: '2',
    AI_RATE_LIMIT_WINDOW_MS: '60000',
    AI_RATE_LIMIT_MAX: '2',
  });

  function createAuthApp() {
    const app = express();

    const authRateLimit = createAuthRateLimit(env);

    app.post('/login', authRateLimit, (_req, res) => {
      res.status(200).json({ success: true });
    });

    app.post('/register', authRateLimit, (_req, res) => {
      res.status(200).json({ success: true });
    });

    app.use(errorHandler);

    return app;
  }

  function createAiApp() {
    const app = express();

    const aiRateLimit = createAiRateLimit(env);

    app.use((req, _res, next) => {
      const userId = req.get('x-test-user-id');

      if (userId) {
        const identity: SupabaseUser = {
          id: userId,
          aud: 'authenticated',
          created_at: '2026-01-01T00:00:00Z',
          app_metadata: {},
          user_metadata: {},
        };

        req.authUser = identity;
      }

      next();
    });

    app.post('/interpret', aiRateLimit, (_req, res) => {
      res.status(200).json({ success: true });
    });

    app.post('/converse', aiRateLimit, (_req, res) => {
      res.status(200).json({ success: true });
    });

    app.use(errorHandler);

    return app;
  }

  describe('Authentication rate limit', () => {
    it('should allow requests within the authentication limit', async () => {
      const app = createAuthApp();

      const first = await request(app).post('/login');
      const second = await request(app).post('/login');

      expect(first.status).toBe(200);
      expect(second.status).toBe(200);
    });

    it('should reject requests exceeding the authentication limit', async () => {
      const app = createAuthApp();

      await request(app).post('/login');
      await request(app).post('/login');

      const response = await request(app).post('/login');

      expect(response.status).toBe(429);

      expect(response.body.error.code).toBe('AUTH_RATE_LIMIT_EXCEEDED');

      expect(response.headers['retry-after']).toBeDefined();
    });

    it('should share the limit across authentication endpoints', async () => {
      const app = createAuthApp();

      await request(app).post('/login');
      await request(app).post('/register');

      const response = await request(app).post('/login');

      expect(response.status).toBe(429);

      expect(response.body.error.code).toBe('AUTH_RATE_LIMIT_EXCEEDED');
    });
  });

  describe('AI rate limit', () => {
    it('should allow authenticated requests within the limit', async () => {
      const app = createAiApp();

      const first = await request(app).post('/interpret').set('x-test-user-id', 'user-1');

      const second = await request(app).post('/interpret').set('x-test-user-id', 'user-1');

      expect(first.status).toBe(200);
      expect(second.status).toBe(200);
    });

    it('should reject requests exceeding the AI limit', async () => {
      const app = createAiApp();

      await request(app).post('/interpret').set('x-test-user-id', 'user-1');

      await request(app).post('/interpret').set('x-test-user-id', 'user-1');

      const response = await request(app).post('/interpret').set('x-test-user-id', 'user-1');

      expect(response.status).toBe(429);

      expect(response.body.error.code).toBe('AI_RATE_LIMIT_EXCEEDED');

      expect(response.headers['retry-after']).toBeDefined();
    });

    it('should maintain independent limits for different users', async () => {
      const app = createAiApp();

      await request(app).post('/interpret').set('x-test-user-id', 'user-1');

      await request(app).post('/interpret').set('x-test-user-id', 'user-1');

      const blocked = await request(app).post('/interpret').set('x-test-user-id', 'user-1');

      const allowed = await request(app).post('/interpret').set('x-test-user-id', 'user-2');

      expect(blocked.status).toBe(429);
      expect(allowed.status).toBe(200);
    });

    it('should share the limit across AI endpoints', async () => {
      const app = createAiApp();

      await request(app).post('/interpret').set('x-test-user-id', 'user-1');

      await request(app).post('/converse').set('x-test-user-id', 'user-1');

      const response = await request(app).post('/interpret').set('x-test-user-id', 'user-1');

      expect(response.status).toBe(429);

      expect(response.body.error.code).toBe('AI_RATE_LIMIT_EXCEEDED');
    });

    it('should reject requests without an authenticated identity', async () => {
      const app = createAiApp();

      const response = await request(app).post('/interpret');

      expect(response.status).toBe(401);

      expect(response.body.error.code).toBe('UNAUTHORIZED');
    });
  });
});
