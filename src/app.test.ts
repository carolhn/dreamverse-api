import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { createApp } from './app.js';

describe('DreamVerse API', () => {
  it('should return the welcome message', async () => {
    const response = await request(createApp()).get('/');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      message: 'Welcome to DreamVerse API',
    });
  });

  it('should return HTTP 404 for unknown routes', async () => {
    const response = await request(createApp()).get('/unknown');

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      error: {
        code: 'ROUTE_NOT_FOUND',
        message: 'Route not found',
      },
    });
  });

  it('should return HTTP 400 for invalid JSON', async () => {
    const response = await request(createApp())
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

  it('should return the application health status', async () => {
    const response = await request(createApp()).get('/health');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      status: 'ok',
    });
    expect(response.headers['content-type']).toMatch(/application\/json/);
  });
});
