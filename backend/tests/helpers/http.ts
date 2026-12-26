import { vi, type Mock } from 'vitest';
import type { NextFunction, Response } from 'express';
import type { Role } from '@prisma/client';
import type { AuthenticatedRequest } from '../../src/middlewares/auth.middleware';

export type MockResponse = Response & {
  status: Mock;
  json: Mock;
  send: Mock;
  setHeader: Mock;
};

/** Builds a minimal Express request for calling controllers and middleware directly. */
export const mockRequest = (overrides: Partial<AuthenticatedRequest> = {}): AuthenticatedRequest =>
  ({
    params: {},
    query: {},
    body: {},
    headers: {},
    ...overrides,
  }) as AuthenticatedRequest;

/** A logged-in user to attach to a mock request. */
export const asUser = (id: number, role: Role, email = `user${id}@example.com`) => ({
  user: { id, role, email },
});

/** Builds an Express response whose status/json/send calls can be inspected. */
export const mockResponse = (): MockResponse => {
  const res = {} as MockResponse;
  res.status = vi.fn(() => res);
  res.json = vi.fn(() => res);
  res.send = vi.fn(() => res);
  res.setHeader = vi.fn(() => res);
  return res;
};

export const mockNext = (): NextFunction & Mock => vi.fn() as NextFunction & Mock;
