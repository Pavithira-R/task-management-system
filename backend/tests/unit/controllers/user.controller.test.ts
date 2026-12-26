import { describe, expect, it } from 'vitest';
import { getSearchableUsers } from '../../../src/controllers/user.controller';
import { prismaMock } from '../../helpers/prisma-mock';
import { mockRequest, mockResponse } from '../../helpers/http';

describe('getSearchableUsers', () => {
  it('returns an empty list without querying when the search term is shorter than 2 characters', async () => {
    const res = mockResponse();

    await getSearchableUsers(mockRequest({ query: { search: 'a' } }), res);

    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({ success: true, data: [] });
    expect(prismaMock.user.findMany).not.toHaveBeenCalled();
  });

  it('returns matching active users for a valid search term', async () => {
    const users = [{ id: 10, name: 'Raj', email: 'raj@gmail.com', role: 'COLLABORATOR' }];
    prismaMock.user.findMany.mockResolvedValue(users);
    const res = mockResponse();

    await getSearchableUsers(mockRequest({ query: { search: 'raj', limit: '20', offset: '0' } }), res);

    expect(res.json).toHaveBeenCalledWith({ success: true, data: users });
    expect(prismaMock.user.findMany.mock.calls[0][0].where.status).toBe('ACTIVE');
  });

  it('caps the page size at 50 users', async () => {
    prismaMock.user.findMany.mockResolvedValue([]);

    await getSearchableUsers(mockRequest({ query: { search: 'raj', limit: '500' } }), mockResponse());

    expect(prismaMock.user.findMany.mock.calls[0][0].take).toBe(50);
  });
});
