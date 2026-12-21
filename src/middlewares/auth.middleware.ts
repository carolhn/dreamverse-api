import { AppError } from '../errors/app-error.js';
import { getAuthenticatedUser } from '../services/auth.service.js';
import type { User as SupabaseUser } from '@supabase/supabase-js';
import type { RequestHandler } from 'express';

declare module 'express-serve-static-core' {
  interface Request {
    authUser?: SupabaseUser;
  }
}

function createAuthenticationMiddleware(allowPendingDeletion = false): RequestHandler {
  return async (req, _res, next) => {
    const authorization = req.get('authorization');

    const accessToken = authorization?.match(/^Bearer\s+(\S+)$/i)?.[1];

    if (!accessToken) {
      throw new AppError('Authentication is required.', 401, 'UNAUTHORIZED');
    }

    req.authUser = allowPendingDeletion
      ? await getAuthenticatedUser(accessToken, {
          allowPendingDeletion: true,
        })
      : await getAuthenticatedUser(accessToken);

    next();
  };
}

export const authenticate = createAuthenticationMiddleware();

export const authenticateForAccountDeletion = createAuthenticationMiddleware(true);
