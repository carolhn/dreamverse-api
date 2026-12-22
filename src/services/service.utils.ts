import { AppError } from '../errors/app-error.js';
import type { Sequelize } from 'sequelize';

export function requireDatabase(database: Sequelize | undefined): Sequelize {
  if (!database) {
    throw new AppError('Database is not initialized.', 500, 'DATABASE_NOT_INITIALIZED');
  }

  return database;
}
