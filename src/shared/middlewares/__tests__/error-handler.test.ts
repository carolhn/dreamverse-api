import type { Request, Response } from 'express';
import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';

import { AppError } from '../../errors/app-error.js';
import { errorHandler } from '../error-handler.js';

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

  it('should forward the error when response headers have already been sent', () => {
    const error = new Error('Unexpected error');
    const req = {} as Request;
    const res = { headersSent: true } as Response;
    const next = vi.fn();

    errorHandler(error, req, res, next);

    expect(next).toHaveBeenCalledWith(error);
  });
});
