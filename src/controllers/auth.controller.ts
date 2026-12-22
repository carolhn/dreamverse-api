import {
  forgotPasswordSchema,
  loginSchema,
  logoutSchema,
  refreshSessionSchema,
  registerSchema,
  resetPasswordSchema,
} from '../schemas/auth.schemas.js';
import * as authService from '../services/auth.service.js';
import { requireAuthUser, validateInput } from './controller.utils.js';
import type { RequestHandler } from 'express';

export const register: RequestHandler = async (req, res) => {
  const input = validateInput(registerSchema, req.body, 'body');

  await authService.register(input);

  res.status(202).json({
    message: 'If registration is successful, a confirmation email will be sent.',
  });
};

export const login: RequestHandler = async (req, res) => {
  const input = validateInput(loginSchema, req.body, 'body');

  const result = await authService.login(input);

  res.status(200).json(result);
};

export const logout: RequestHandler = async (req, res) => {
  const input = validateInput(logoutSchema, req.body, 'body');

  await authService.logout(input);

  res.status(204).end();
};

export const refreshSession: RequestHandler = async (req, res) => {
  const input = validateInput(refreshSessionSchema, req.body, 'body');

  const result = await authService.refreshSession(input);

  res.status(200).json(result);
};

export const forgotPassword: RequestHandler = async (req, res) => {
  const input = validateInput(forgotPasswordSchema, req.body, 'body');

  await authService.forgotPassword(input);

  res.status(202).json({
    message: 'If the account exists, a password recovery email will be sent.',
  });
};

export const resetPassword: RequestHandler = async (req, res) => {
  const input = validateInput(resetPasswordSchema, req.body, 'body');

  await authService.resetPassword(input);

  res.status(204).end();
};

export const getMe: RequestHandler = async (req, res) => {
  const identity = requireAuthUser(req);

  const user = await authService.syncUserProfile(identity);

  res.status(200).json(user);
};
