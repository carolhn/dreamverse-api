import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { createApp } from '../../app.js';

describe('GET /health', () => {
  it('should return HTTP 200', async () => {
    const response = await request(createApp()).get('/health');

    expect(response.status).toBe(200);
  });

  it('should return the expected health status', async () => {
    const response = await request(createApp()).get('/health');

    expect(response.body).toEqual({
      status: 'ok',
    });
  });

  it('should return JSON content', async () => {
    const response = await request(createApp()).get('/health');

    expect(response.headers['content-type']).toMatch(/application\/json/);
  });
});
