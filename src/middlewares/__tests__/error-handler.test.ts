import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { AppError } from '../../errors/app-error.js';
import { errorHandler } from '../error-handler.js';
import type { Request, Response } from 'express';

describe('errorHandler', () => {
  it('should handle a known application error', async () => {
    const app = express();

    app.get('/test', () => {
      throw new AppError('Access denied', 403, 'ACCESS_DENIED');
    });

    app.use(errorHandler);

    const response = await request(app).get('/test');

    expect(response.status).toBe(403);
    expect(response.body).toEqual({
      error: {
        code: 'ACCESS_DENIED',
        message: 'Access denied',
      },
    });
  });

  it.each([new Error('Sensitive internal error'), 'Unknown error'])(
    'should return HTTP 500 for unexpected errors',
    async (error) => {
      vi.spyOn(console, 'error').mockImplementation(() => {});

      const app = express();

      app.get('/test', () => {
        throw error;
      });

      app.use(errorHandler);

      const response = await request(app).get('/test');

      expect(response.status).toBe(500);
      expect(response.body).toEqual({
        error: {
          code: 'INTERNAL_SERVER_ERROR',
          message: 'An unexpected error occurred',
        },
      });
    },
  );

  it('should forward a sanitized error when response headers have already been sent', () => {
    const error = new Error('Sensitive internal error');
    const req = {} as Request;
    const res = { headersSent: true } as Response;
    const next = vi.fn();

    errorHandler(error, req, res, next);

    expect(next).toHaveBeenCalledOnce();
    expect(next).toHaveBeenCalledWith(new Error('An unexpected error occurred'));
    expect(next.mock.calls[0]?.[0]).not.toBe(error);
  });

  it('should not expose sensitive information in logs or HTTP responses', async () => {
    const secret = 'test-sensitive-api-key';

    const error = new Error(`Provider request failed: ${secret}`, {
      cause: {
        apiKey: secret,
      },
    });

    error.name = secret;

    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});

    const app = express();

    app.get('/test', () => {
      throw error;
    });

    app.use(errorHandler);

    const response = await request(app).get('/test');

    expect(response.status).toBe(500);

    expect(response.body).toEqual({
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: 'An unexpected error occurred',
      },
    });

    expect(response.text).not.toContain(secret);
    expect(consoleError).toHaveBeenCalledExactlyOnceWith('Unexpected API error');
  });
});
