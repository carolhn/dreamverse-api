import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import * as yup from 'yup';

import { errorHandler } from '../error-handler.js';
import { validateRequest } from '../validate-request.js';

const schema = yup.object({
  message: yup.string().trim().min(3).required(),
});

function createTestApp(validationSchema: yup.AnyObjectSchema = schema) {
  const app = express();

  app.use(express.json());

  app.post('/test', validateRequest(validationSchema), (req, res) => {
    res.status(200).json(req.body);
  });

  app.use(errorHandler);

  return app;
}

describe('validateRequest', () => {
  it('should accept a valid request body', async () => {
    const response = await request(createTestApp()).post('/test').send({ message: 'My dream' });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      message: 'My dream',
    });
  });

  it('should transform validated values', async () => {
    const response = await request(createTestApp()).post('/test').send({ message: '  My dream  ' });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      message: 'My dream',
    });
  });

  it('should remove unknown properties', async () => {
    const response = await request(createTestApp()).post('/test').send({
      message: 'My dream',
      unknownProperty: 'unexpected value',
    });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      message: 'My dream',
    });
  });

  it.each([{}, { message: '' }, { message: 'Hi' }])(
    'should reject an invalid request body',
    async (payload) => {
      const response = await request(createTestApp()).post('/test').send(payload);

      expect(response.status).toBe(400);
      expect(response.body).toEqual({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid request body',
        },
      });
    },
  );

  it('should forward unexpected validation errors', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const invalidSchema = yup.object({
      message: yup.string().test('unexpected-error', () => {
        throw new Error('Unexpected validation error');
      }),
    });

    const response = await request(createTestApp(invalidSchema))
      .post('/test')
      .send({ message: 'My dream' });

    expect(response.status).toBe(500);
    expect(response.body).toEqual({
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: 'An unexpected error occurred',
      },
    });
  });
});
