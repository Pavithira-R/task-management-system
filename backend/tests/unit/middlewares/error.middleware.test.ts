import { describe, expect, it, vi } from 'vitest';
import { errorHandler } from '../../../src/middlewares/error.middleware';
import { notFoundHandler } from '../../../src/middlewares/notFound.middleware';
import { AppError } from '../../../src/utils/AppError';
import { mockNext, mockRequest, mockResponse } from '../../helpers/http';

describe('errorHandler', () => {
  it('uses the status code and message of an AppError', () => {
    const res = mockResponse();

    errorHandler(new AppError('Task not found', 404), mockRequest(), res, mockNext());

    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.json).toHaveBeenCalledWith({ success: false, message: 'Task not found' });
  });

  it('hides the details of unexpected errors behind a 500 response', () => {
    const res = mockResponse();

    errorHandler(new Error('database password leaked here'), mockRequest(), res, mockNext());

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({ success: false, message: 'Internal Server Error' });
  });

  it('does not include the stack trace outside development', () => {
    const res = mockResponse();

    errorHandler(new AppError('Bad request', 400), mockRequest(), res, mockNext());

    expect(res.json.mock.calls[0][0]).not.toHaveProperty('stack');
  });
});

describe('notFoundHandler', () => {
  it('passes a 404 error naming the route to the error handler', () => {
    const next = vi.fn();

    notFoundHandler(mockRequest({ originalUrl: '/api/unknown' }), mockResponse(), next);

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 404, message: 'Route /api/unknown not found' }));
  });
});
