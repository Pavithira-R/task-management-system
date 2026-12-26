import { describe, expect, it } from 'vitest';
import { Role } from '@prisma/client';
import { checkRole } from '../../../src/middlewares/role.middleware';
import { asUser, mockNext, mockRequest, mockResponse } from '../../helpers/http';

describe('checkRole', () => {
  const adminsAndManagers = checkRole([Role.ADMIN, Role.PROJECT_MANAGER]);

  it('calls next() when the user has an allowed role', () => {
    const next = mockNext();
    const res = mockResponse();

    adminsAndManagers(mockRequest(asUser(1, Role.PROJECT_MANAGER)), res, next);

    expect(next).toHaveBeenCalledOnce();
    expect(res.status).not.toHaveBeenCalled();
  });

  it('responds 403 when the user\'s role is not allowed', () => {
    const next = mockNext();
    const res = mockResponse();

    adminsAndManagers(mockRequest(asUser(2, Role.COLLABORATOR)), res, next);

    expect(res.status).toHaveBeenCalledWith(403);
    expect(next).not.toHaveBeenCalled();
  });

  it('responds 401 when there is no logged-in user', () => {
    const next = mockNext();
    const res = mockResponse();

    adminsAndManagers(mockRequest(), res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });
});
