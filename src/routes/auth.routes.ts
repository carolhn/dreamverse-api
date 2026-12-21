import { Router } from 'express';
import * as authController from '../controllers/auth.controller.js';
import { authenticate } from '../middlewares/auth.middleware.js';
import { createAuthRateLimit } from '../middlewares/rate-limit.middleware.js';
import type { SecurityEnv } from '../config/env.js';

export function createAuthRouter(securityEnv: SecurityEnv) {
  const router = Router();

  const authRateLimit = createAuthRateLimit(securityEnv);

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

  return router;
}
