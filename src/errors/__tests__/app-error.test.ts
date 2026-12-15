import { describe, expect, it } from 'vitest';

import { AppError } from '../app-error.js';

describe('AppError', () => {
  it('should create an application error with the expected properties', () => {
    const error = new AppError('Dream not found', 404, 'DREAM_NOT_FOUND');

    expect(error).toBeInstanceOf(Error);
    expect(error).toBeInstanceOf(AppError);
    expect(error.name).toBe('AppError');
    expect(error.message).toBe('Dream not found');
    expect(error.statusCode).toBe(404);
    expect(error.code).toBe('DREAM_NOT_FOUND');
  });
});
