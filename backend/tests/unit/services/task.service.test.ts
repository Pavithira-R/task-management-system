import { beforeEach, describe, expect, it } from 'vitest';
import { Role } from '@prisma/client';
import { TaskService } from '../../../src/services/task.service';
import { prismaMock } from '../../helpers/prisma-mock';

describe('TaskService', () => {
  describe('createTask', () => {
    it.each([Role.ADMIN, Role.COLLABORATOR])('does not allow %s to create tasks', async (role) => {
      await expect(
        TaskService.createTask({ title: 'New Task', projectId: 1, creatorId: 1, creatorRole: role })
      ).rejects.toMatchObject({ statusCode: 403 });
    });
  });

  describe('updateTaskStatus', () => {
    const ASSIGNED_USER = 4;
    const UNASSIGNED_USER = 5;

    beforeEach(() => {
      prismaMock.task.findUnique.mockResolvedValue({
        id: 100,
        projectId: 1,
        title: 'Collaborator task',
        creatorId: 2,
        assignees: [],
      });
      prismaMock.taskAssignment.findUnique.mockImplementation(async (args) =>
        args.where.taskId_userId.userId === ASSIGNED_USER ? { taskId: 100, userId: ASSIGNED_USER } : null
      );
      prismaMock.task.update.mockResolvedValue({ id: 100, status: 'COMPLETED' });
      prismaMock.taskActivity.create.mockResolvedValue({});
      prismaMock.user.findMany.mockResolvedValue([{ id: 1 }]); // one admin
      prismaMock.notification.create.mockImplementation(async ({ data }) => ({ id: 1, ...data }));
    });

    it('blocks a collaborator who is not assigned to the task', async () => {
      await expect(
        TaskService.updateTaskStatus({
          taskId: 100,
          status: 'COMPLETED',
          userId: UNASSIGNED_USER,
          userRole: Role.COLLABORATOR,
        })
      ).rejects.toMatchObject({ statusCode: 403 });

      expect(prismaMock.task.update).not.toHaveBeenCalled();
    });

    it('lets an assigned collaborator change the status', async () => {
      const result = await TaskService.updateTaskStatus({
        taskId: 100,
        status: 'COMPLETED',
        userId: ASSIGNED_USER,
        userRole: Role.COLLABORATOR,
      });

      expect(result.status).toBe('COMPLETED');
    });

    it('notifies the task creator and admins, but not the user who made the change', async () => {
      await TaskService.updateTaskStatus({
        taskId: 100,
        status: 'COMPLETED',
        userId: ASSIGNED_USER,
        userRole: Role.COLLABORATOR,
      });

      const notifiedUsers = prismaMock.notification.create.mock.calls.map(([args]) => args.data.userId);
      expect(notifiedUsers.sort()).toEqual([1, 2]);
    });
  });
});
