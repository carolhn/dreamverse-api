import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createTestApp } from './helpers/app.js';

describe('DreamVerse API', () => {
  it('should return HTTP 404 for unknown routes', async () => {
    const response = await request(
      createTestApp({ generate: vi.fn() }, { transcribe: vi.fn() }, (_req, _res, next) => next()),
    ).get('/unknown');

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      error: {
        code: 'ROUTE_NOT_FOUND',
        message: 'Route not found',
      },
    });
  });

  it('should return HTTP 400 for invalid JSON', async () => {
    const response = await request(
      createTestApp({ generate: vi.fn() }, { transcribe: vi.fn() }, (_req, _res, next) => next()),
    )
      .post('/')
      .set('Content-Type', 'application/json')
      .send('{');

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      error: {
        code: 'INVALID_JSON',
        message: 'Invalid JSON request body',
      },
    });
  });
});
