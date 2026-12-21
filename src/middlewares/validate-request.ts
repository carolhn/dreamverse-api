import { ValidationError } from 'yup';
import { AppError } from '../errors/app-error.js';
import type { RequestHandler } from 'express';
import type { AnyObjectSchema } from 'yup';

export function validateRequest(schema: AnyObjectSchema): RequestHandler {
  return async (req, _res, next) => {
    try {
      req.body = await schema.validate(req.body, {
        abortEarly: false,
        stripUnknown: true,
      });

      next();
    } catch (error) {
      if (error instanceof ValidationError) {
        next(new AppError('Invalid request body', 400, 'VALIDATION_ERROR'));
        return;
      }

      next(error);
    }
  };
}
