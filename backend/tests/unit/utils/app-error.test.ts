import { describe, expect, it } from 'vitest';
import { AppError } from '../../../src/utils/AppError';

describe('AppError', () => {
  it('keeps the message and HTTP status code', () => {
    const error = new AppError('Task not found', 404);

    expect(error).toBeInstanceOf(Error);
    expect(error.message).toBe('Task not found');
    expect(error.statusCode).toBe(404);
  });

  it('is marked as an operational error by default', () => {
    expect(new AppError('Bad request', 400).isOperational).toBe(true);
    expect(new AppError('Crash', 500, false).isOperational).toBe(false);
  });
});
