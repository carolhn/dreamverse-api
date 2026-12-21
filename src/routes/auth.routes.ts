import { Router } from 'express';
import { createAccountDeletionController } from '../controllers/account-deletion.controller.js';
import * as authController from '../controllers/auth.controller.js';
import { authenticate, authenticateForAccountDeletion } from '../middlewares/auth.middleware.js';
import { createAuthRateLimit } from '../middlewares/rate-limit.middleware.js';
import type { SecurityEnv } from '../config/env.js';
import type { createAccountDeletionService } from '../services/account-deletion.service.js';

type AccountDeletionService = ReturnType<typeof createAccountDeletionService>;

export function createAuthRouter(
  securityEnv: SecurityEnv,
  accountDeletionService: AccountDeletionService,
) {
  const router = Router();

  const authRateLimit = createAuthRateLimit(securityEnv);

  const accountDeletionController = createAccountDeletionController(accountDeletionService);

  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');

    next();
  });

  router.post('/register', authRateLimit, authController.register);
  router.post('/login', authRateLimit, authController.login);
  router.post('/logout', authController.logout);
  router.post('/refresh', authRateLimit, authController.refreshSession);
  router.post('/forgot-password', authRateLimit, authController.forgotPassword);
  router.post('/reset-password', authRateLimit, authController.resetPassword);

  router.get('/me', authenticate, authController.getMe);

  router.delete(
    '/me',
    authRateLimit,
    authenticateForAccountDeletion,
    accountDeletionController.deleteAccount,
  );

  return router;
}
