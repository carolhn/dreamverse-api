import { Op } from 'sequelize';
import { AppError } from '../errors/app-error.js';

export function savedDreamWhere(userId: string) {
  return {
    userId,
    savedAt: {
      [Op.ne]: null,
    },
  };
}

export function dreamNotFound(): AppError {
  return new AppError('Dream not found.', 404, 'DREAM_NOT_FOUND');
}
