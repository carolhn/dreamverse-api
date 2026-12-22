import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTestApp } from '../../__tests__/helpers/app.js';
import { openApiDocument } from '../index.js';

describe('OpenAPI Routes', () => {
  function createApp() {
    return createTestApp({ generate: vi.fn() }, { transcribe: vi.fn() }, (_req, _res, next) =>
      next(),
    );
  }

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  describe('GET /openapi.json', () => {
    it('should return the OpenAPI specification', async () => {
      const response = await request(createApp()).get('/openapi.json');

      expect(response.status).toBe(200);

      expect(response.headers['content-type']).toContain('application/json');

      expect(response.body).toEqual(openApiDocument);
    });

    it('should expose the specification without authentication', async () => {
      const response = await request(createApp()).get('/openapi.json');

      expect(response.status).toBe(200);
      expect(response.body.openapi).toBe('3.0.3');
    });
  });

  describe('GET /docs/', () => {
    it('should expose the Swagger UI documentation', async () => {
      const response = await request(createApp()).get('/docs/');

      expect(response.status).toBe(200);
      expect(response.headers['content-type']).toContain('text/html');
      expect(response.text).toContain('DreamVerse API Documentation');
      expect(response.text).toContain('swagger-ui');
    });

    it('should expose the Swagger UI initialization script', async () => {
      const response = await request(createApp()).get('/docs/swagger-ui-init.js');

      expect(response.status).toBe(200);
      expect(response.text).toContain('/openapi.json');
    });
  });

  describe('Security headers', () => {
    it('should preserve the Content Security Policy', async () => {
      const response = await request(createApp()).get('/docs/');

      expect(response.headers['content-security-policy']).toContain("script-src 'self'");

      expect(response.headers['x-content-type-options']).toBe('nosniff');

      expect(response.headers['x-powered-by']).toBeUndefined();
    });

    it('should allow binary image previews in the documentation', async () => {
      const response = await request(createApp()).get('/docs/');

      expect(response.headers['content-security-policy']).toContain("img-src 'self' data: blob:");
    });

    it('should not upgrade insecure requests in development documentation', async () => {
      vi.stubEnv('NODE_ENV', 'development');

      const response = await request(createApp()).get('/docs/');

      expect(response.headers['content-security-policy']).not.toContain(
        'upgrade-insecure-requests',
      );
    });

    it('should upgrade insecure requests in production documentation', async () => {
      vi.stubEnv('NODE_ENV', 'production');

      const response = await request(createApp()).get('/docs/');

      expect(response.headers['content-security-policy']).toContain('upgrade-insecure-requests');
    });

    it('should preserve the default security policy outside the documentation', async () => {
      const response = await request(createApp()).get('/openapi.json');

      expect(response.headers['content-security-policy']).toContain("img-src 'self' data:");

      expect(response.headers['content-security-policy']).not.toContain('blob:');
    });
  });
});
