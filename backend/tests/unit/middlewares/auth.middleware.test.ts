import { describe, expect, it } from 'vitest';
import { Role } from '@prisma/client';
import { authenticateUser } from '../../../src/middlewares/auth.middleware';
import { generateAccessToken, generateRefreshToken } from '../../../src/utils/jwt';
import { prismaMock } from '../../helpers/prisma-mock';
import { mockNext, mockRequest, mockResponse } from '../../helpers/http';

const activeUser = {
  id: 7,
  email: 'pm@example.com',
  role: Role.PROJECT_MANAGER,
  status: 'ACTIVE',
  mustChangePassword: false,
};

const runWithHeader = async (authorization?: string) => {
  const req = mockRequest({ headers: authorization ? { authorization } : {} });
  const next = mockNext();
  await authenticateUser(req, mockResponse(), next);
  return { req, next };
};

describe('authenticateUser', () => {
  it('attaches the user to the request for a valid token', async () => {
    prismaMock.user.findUnique.mockResolvedValue(activeUser);

    const { req, next } = await runWithHeader(`Bearer ${generateAccessToken({ userId: 7 })}`);

    expect(next).toHaveBeenCalledWith();
    expect(req.user).toEqual({
      id: 7,
      email: 'pm@example.com',
      role: Role.PROJECT_MANAGER,
      mustChangePassword: false,
    });
  });

  it.each([
    ['there is no Authorization header', undefined],
    ['the header does not use the Bearer scheme', 'Basic abc123'],
    ['the token is not a valid JWT', 'Bearer not-a-token'],
  ])('rejects with 401 when %s', async (_case, header) => {
    const { next } = await runWithHeader(header);

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 401 }));
    expect(prismaMock.user.findUnique).not.toHaveBeenCalled();
  });

  it('rejects a refresh token used as an access token', async () => {
    const { next } = await runWithHeader(`Bearer ${generateRefreshToken({ userId: 7 })}`);

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 401 }));
  });

  it('rejects a token without a user ID', async () => {
    const { next } = await runWithHeader(`Bearer ${generateAccessToken({ email: 'x@example.com' })}`);

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 401 }));
  });

  it('rejects with 401 when the user no longer exists', async () => {
    prismaMock.user.findUnique.mockResolvedValue(null);

    const { next } = await runWithHeader(`Bearer ${generateAccessToken({ userId: 7 })}`);

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 401 }));
  });

  it('rejects with 403 when the account is deactivated', async () => {
    prismaMock.user.findUnique.mockResolvedValue({ ...activeUser, status: 'INACTIVE' });

    const { req, next } = await runWithHeader(`Bearer ${generateAccessToken({ userId: 7 })}`);

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 403 }));
    expect(req.user).toBeUndefined();
  });
});
