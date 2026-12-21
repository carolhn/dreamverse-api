import { rateLimit } from 'express-rate-limit';
import { AppError } from '../errors/app-error.js';
import type { SecurityEnv } from '../config/env.js';

export function createAuthRateLimit(env: SecurityEnv) {
  return rateLimit({
    windowMs: env.AUTH_RATE_LIMIT_WINDOW_MS,

    limit: env.AUTH_RATE_LIMIT_MAX,

    standardHeaders: 'draft-8',

    legacyHeaders: false,

    handler: (_req, _res, next) => {
      next(
        new AppError(
          'Too many authentication requests. Please try again later.',
          429,
          'AUTH_RATE_LIMIT_EXCEEDED',
        ),
      );
    },
  });
}

export function createAiRateLimit(env: SecurityEnv) {
  return rateLimit({
    windowMs: env.AI_RATE_LIMIT_WINDOW_MS,

    limit: env.AI_RATE_LIMIT_MAX,

    standardHeaders: 'draft-8',

    legacyHeaders: false,

    keyGenerator: (req) => {
      if (!req.authUser?.id) {
        throw new AppError('Authentication is required.', 401, 'UNAUTHORIZED');
      }

      return req.authUser.id;
    },

    handler: (_req, _res, next) => {
      next(
        new AppError(
          'Too many AI requests. Please try again later.',
          429,
          'AI_RATE_LIMIT_EXCEEDED',
        ),
      );
    },
  });
}
