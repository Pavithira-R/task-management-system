import { beforeEach, describe, expect, it } from 'vitest';
import { Role } from '@prisma/client';
import { NotificationController } from '../../../src/controllers/notification.controller';
import { prismaMock } from '../../helpers/prisma-mock';
import { asUser, mockNext, mockRequest, mockResponse } from '../../helpers/http';

const OWNER_ID = 9;

describe('NotificationController', () => {
  beforeEach(() => {
    prismaMock.notification.findUnique.mockResolvedValue({
      id: 50,
      userId: OWNER_ID,
      message: 'Test message',
      isRead: false,
    });
  });

  describe.each([
    ['markAsRead', NotificationController.markAsRead, 'update'],
    ['deleteNotification', NotificationController.deleteNotification, 'delete'],
  ] as const)('%s', (_name, handler, prismaMethod) => {
    it('blocks a user from changing another user\'s notification', async () => {
      const res = mockResponse();

      await handler(mockRequest({ params: { id: '50' }, ...asUser(2, Role.COLLABORATOR) }), res, mockNext());

      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: false }));
      expect(prismaMock.notification[prismaMethod]).not.toHaveBeenCalled();
    });

    it('lets the owner change their own notification', async () => {
      const res = mockResponse();

      await handler(mockRequest({ params: { id: '50' }, ...asUser(OWNER_ID, Role.COLLABORATOR) }), res, mockNext());

      expect(res.status).toHaveBeenCalledWith(200);
      expect(prismaMock.notification[prismaMethod]).toHaveBeenCalled();
    });

    it('returns 404 when the notification does not exist', async () => {
      prismaMock.notification.findUnique.mockResolvedValue(null);
      const res = mockResponse();

      await handler(mockRequest({ params: { id: '50' }, ...asUser(OWNER_ID, Role.COLLABORATOR) }), res, mockNext());

      expect(res.status).toHaveBeenCalledWith(404);
    });
  });
});
