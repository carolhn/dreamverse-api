import { AppError } from '../errors/app-error.js';
import type { Request } from 'express';

export function requireAuthUser(req: Request) {
  if (!req.authUser) {
    throw new AppError('Authentication is required.', 401, 'UNAUTHORIZED');
  }

  return req.authUser;
}
