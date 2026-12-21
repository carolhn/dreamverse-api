import { ValidationError } from 'yup';
import { AppError } from '../errors/app-error.js';
import {
  forgotPasswordSchema,
  loginSchema,
  logoutSchema,
  refreshSessionSchema,
  registerSchema,
  resetPasswordSchema,
} from '../schemas/auth.schemas.js';
import * as authService from '../services/auth.service.js';
import type { RequestHandler } from 'express';
import type { Schema } from 'yup';

function validate<T>(schema: Schema<T>, body: unknown): T {
  try {
    return schema.validateSync(body, {
      abortEarly: false,
      strict: true,
    });
  } catch (error) {
    if (error instanceof ValidationError) {
      throw new AppError('Invalid request body.', 400, 'VALIDATION_ERROR');
    }

    throw error;
  }
}

export const register: RequestHandler = async (req, res) => {
  const input = validate(registerSchema, req.body);

  await authService.register(input);

  res.status(202).json({
    message: 'If registration is successful, a confirmation email will be sent.',
  });
};

export const login: RequestHandler = async (req, res) => {
  const input = validate(loginSchema, req.body);

  const result = await authService.login(input);

  res.status(200).json(result);
};

export const logout: RequestHandler = async (req, res) => {
  const input = validate(logoutSchema, req.body);

  await authService.logout(input);

  res.status(204).end();
};

export const refreshSession: RequestHandler = async (req, res) => {
  const input = validate(refreshSessionSchema, req.body);

  const result = await authService.refreshSession(input);

  res.status(200).json(result);
};

export const forgotPassword: RequestHandler = async (req, res) => {
  const input = validate(forgotPasswordSchema, req.body);

  await authService.forgotPassword(input);

  res.status(202).json({
    message: 'If the account exists, a password recovery email will be sent.',
  });
};

export const resetPassword: RequestHandler = async (req, res) => {
  const input = validate(resetPasswordSchema, req.body);

  await authService.resetPassword(input);

  res.status(204).end();
};

export const getMe: RequestHandler = async (req, res) => {
  if (!req.authUser) {
    throw new AppError('Authentication is required.', 401, 'UNAUTHORIZED');
  }

  const user = await authService.syncUserProfile(req.authUser);

  res.status(200).json(user);
};
