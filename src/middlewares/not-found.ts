import { AppError } from '../errors/app-error.js';
import type { RequestHandler } from 'express';

export const notFound: RequestHandler = (_req, _res, next) => {
  next(new AppError('Route not found', 404, 'ROUTE_NOT_FOUND'));
};
