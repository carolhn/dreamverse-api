import { ValidationError } from 'yup';
import { AppError } from '../errors/app-error.js';
import type { Request } from 'express';
import type { Schema } from 'yup';

const validationOptions = {
  body: {
    abortEarly: false,
    strict: true,
  },
  parameters: {
    abortEarly: false,
    stripUnknown: true,
  },
  identifier: {
    strict: true,
  },
};

type ValidationTarget = keyof typeof validationOptions;

export function requireAuthUser(req: Request) {
  if (!req.authUser) {
    throw new AppError('Authentication is required.', 401, 'UNAUTHORIZED');
  }

  return req.authUser;
}

export function validateInput<T>(schema: Schema<T>, value: unknown, target: ValidationTarget): T {
  try {
    return schema.validateSync(value, validationOptions[target]);
  } catch (error) {
    if (error instanceof ValidationError) {
      const message = target === 'body' ? 'Invalid request body.' : 'Invalid request parameters.';

      throw new AppError(message, 400, 'VALIDATION_ERROR');
    }

    throw error;
  }
}
