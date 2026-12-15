import { Router } from 'express';

import { authenticate } from '../middlewares/auth.middleware.js';

import * as authController from '../controllers/auth.controller.js';

export const authRouter = Router();

authRouter.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

authRouter.post('/register', authController.register);
authRouter.post('/login', authController.login);
authRouter.post('/logout', authController.logout);
authRouter.post('/refresh', authController.refreshSession);
authRouter.post('/forgot-password', authController.forgotPassword);
authRouter.post('/reset-password', authController.resetPassword);

authRouter.get('/me', authenticate, authController.getMe);
