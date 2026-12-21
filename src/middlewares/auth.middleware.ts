import { AppError } from '../errors/app-error.js';
import { getAuthenticatedUser } from '../services/auth.service.js';
import type { User as SupabaseUser } from '@supabase/supabase-js';
import type { RequestHandler } from 'express';

declare module 'express-serve-static-core' {
  interface Request {
    authUser?: SupabaseUser;
  }
}

export const authenticate: RequestHandler = async (req, _res, next) => {
  const authorization = req.get('authorization');

  const accessToken = authorization?.match(/^Bearer\s+(\S+)$/i)?.[1];

  if (!accessToken) {
    throw new AppError('Authentication is required.', 401, 'UNAUTHORIZED');
  }

  req.authUser = await getAuthenticatedUser(accessToken);

  next();
};
