import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ActivityType, Role } from '@prisma/client';
import { TaskService } from '../../../src/services/task.service';
import { SocketService } from '../../../src/services/socket.service';
import { StorageService } from '../../../src/services/storage.service';
import { prismaMock } from '../../helpers/prisma-mock';

const ADMIN_ID = 1;
const PM_ID = 2;
const MEMBER_ID = 4;
const NEW_USER_ID = 6;
const OUTSIDER_ID = 9;

const PROJECT = { id: 1, name: 'Website', ownerId: PM_ID, members: [{ userId: PM_ID }, { userId: MEMBER_ID }] };
const TASK = { id: 100, projectId: 1, title: 'Write report', creatorId: PM_ID };

const tomorrow = () => new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

// Members of project 1 are PM_ID and MEMBER_ID; everyone else is an outsider
const mockMembership = () => {
  prismaMock.projectMember.findFirst.mockImplementation(async ({ where }) =>
    [PM_ID, MEMBER_ID].includes(where.userId) ? { projectId: 1, userId: where.userId } : null
  );
  prismaMock.projectMember.findMany.mockImplementation(async ({ where }) =>
    [PM_ID, MEMBER_ID].filter((id) => where.userId.in.includes(id)).map((userId) => ({ projectId: 1, userId }))
  );
};

const activityActions = () => prismaMock.taskActivity.create.mock.calls.map(([args]) => args.data.action);

describe('TaskService', () => {
  describe('with notifications mocked', () => {
    let sendNotification: ReturnType<typeof vi.spyOn>;
    const notifications = () => sendNotification.mock.calls.map(([userId, { type }]) => `${userId}:${type}`);

    beforeEach(() => {
      sendNotification = vi.spyOn(SocketService, 'sendNotification').mockResolvedValue(undefined as never);
      mockMembership();
      prismaMock.project.findUnique.mockResolvedValue(PROJECT);
      prismaMock.task.findUnique.mockResolvedValue(TASK);
      prismaMock.taskActivity.create.mockResolvedValue({});
      // Active-user check returns every requested id; the admin lookup returns ADMIN_ID
      prismaMock.user.findMany.mockImplementation(async ({ where }) =>
        where.id ? where.id.in.map((id: number) => ({ id })) : [{ id: ADMIN_ID }]
      );
    });

    describe('createTask', () => {
      const input = (overrides = {}) => ({
        title: '  Write report ',
        projectId: 1,
        creatorId: PM_ID,
        creatorRole: Role.PROJECT_MANAGER,
        ...overrides,
      });

      beforeEach(() => {
        prismaMock.task.create.mockImplementation(async ({ data }) => ({ id: 100, ...data }));
      });

      it.each([Role.ADMIN, Role.COLLABORATOR])('does not allow %s to create tasks', async (role) => {
        await expect(TaskService.createTask(input({ creatorRole: role }))).rejects.toMatchObject({ statusCode: 403 });
      });

      it('creates the task in the backlog with medium priority by default', async () => {
        const task = await TaskService.createTask(input());

        expect(task).toMatchObject({ title: 'Write report', status: 'BACKLOG', priority: 'MEDIUM' });
        expect(activityActions()).toEqual([ActivityType.CREATED]);
      });

      it.each([
        ['a title shorter than 3 characters', { title: 'ab' }],
        ['an unknown priority', { priority: 'URGENT' }],
        ['an invalid due date', { dueDate: 'next week' }],
        ['a due date in the past', { dueDate: '2020-01-01' }],
      ])('rejects %s', async (_case, overrides) => {
        await expect(TaskService.createTask(input(overrides))).rejects.toMatchObject({ statusCode: 400 });
        expect(prismaMock.task.create).not.toHaveBeenCalled();
      });

      it('accepts a due date in the future', async () => {
        const dueDate = tomorrow();

        await TaskService.createTask(input({ dueDate }));

        expect(prismaMock.task.create.mock.calls[0][0].data.dueDate).toEqual(new Date(dueDate));
      });

      it('returns 404 for a missing project and 403 for a manager outside it', async () => {
        prismaMock.project.findUnique.mockResolvedValueOnce(null);
        await expect(TaskService.createTask(input())).rejects.toMatchObject({ statusCode: 404 });

        await expect(TaskService.createTask(input({ creatorId: OUTSIDER_ID }))).rejects.toMatchObject({
          statusCode: 403,
        });
      });

      it('returns 404 for a deleted project', async () => {
        prismaMock.project.findUnique.mockResolvedValue({ ...PROJECT, isDeleted: true });

        await expect(TaskService.createTask(input())).rejects.toMatchObject({ statusCode: 404 });
        expect(prismaMock.task.create).not.toHaveBeenCalled();
      });

      it('rejects inactive or unknown assignees', async () => {
        prismaMock.user.findMany.mockResolvedValueOnce([{ id: MEMBER_ID }]); // only 1 of 2 is active

        await expect(TaskService.createTask(input({ assigneeIds: [MEMBER_ID, 77] }))).rejects.toMatchObject({
          statusCode: 400,
        });
        expect(prismaMock.task.create).not.toHaveBeenCalled();
      });

      it('adds assignees who are not in the project yet, assigns them and notifies everyone once', async () => {
        await TaskService.createTask(input({ assigneeIds: [MEMBER_ID, NEW_USER_ID] }));

        expect(prismaMock.projectMember.createMany.mock.calls[0][0].data).toEqual([
          { projectId: 1, userId: NEW_USER_ID, role: 'COLLABORATOR' },
        ]);
        expect(prismaMock.taskAssignment.createMany.mock.calls[0][0].data).toEqual([
          { taskId: 100, userId: MEMBER_ID },
          { taskId: 100, userId: NEW_USER_ID },
        ]);
        expect(activityActions()).toEqual([ActivityType.ASSIGNED, ActivityType.CREATED]);
        // Assignees get "assigned", the admin gets "created"; the creator gets nothing
        expect(notifications()).toEqual([
          `${NEW_USER_ID}:PROJECT_MEMBER_ADDED`,
          `${MEMBER_ID}:TASK_ASSIGNED`,
          `${NEW_USER_ID}:TASK_ASSIGNED`,
          `${ADMIN_ID}:TASK_CREATED`,
        ]);
      });
    });

    describe('tasks of deleted projects', () => {
      // The database only returns the task if its project is not deleted
      const taskLookup = () => prismaMock.task.findUnique.mock.calls[0][0].where;

      it.each([
        ['viewing', () => TaskService.getTaskById(100, MEMBER_ID, Role.COLLABORATOR)],
        ['editing', () => TaskService.updateTask({ taskId: 100, title: 'New', userId: PM_ID, userRole: Role.PROJECT_MANAGER })],
        ['deleting', () => TaskService.deleteTask(100, PM_ID, Role.PROJECT_MANAGER)],
        ['changing the status', () => TaskService.updateTaskStatus({ taskId: 100, status: 'TODO', userId: PM_ID, userRole: Role.PROJECT_MANAGER })],
        ['changing the priority', () => TaskService.updateTaskPriority({ taskId: 100, priority: 'LOW', userId: PM_ID, userRole: Role.PROJECT_MANAGER })],
      ])('are treated as not found when %s', async (_action, run) => {
        prismaMock.task.findUnique.mockResolvedValue(null);

        await expect(run()).rejects.toMatchObject({ statusCode: 404 });
        expect(taskLookup()).toEqual({ id: 100, project: { isDeleted: false } });
      });
    });

    describe('getTaskById', () => {
      it('returns the task to a project member', async () => {
        await expect(TaskService.getTaskById(100, MEMBER_ID, Role.COLLABORATOR)).resolves.toEqual(TASK);
      });

      it('lets admins view any task', async () => {
        await expect(TaskService.getTaskById(100, ADMIN_ID, Role.ADMIN)).resolves.toEqual(TASK);
        expect(prismaMock.projectMember.findFirst).not.toHaveBeenCalled();
      });

      it('blocks users outside the project', async () => {
        await expect(TaskService.getTaskById(100, OUTSIDER_ID, Role.COLLABORATOR)).rejects.toMatchObject({
          statusCode: 403,
        });
      });

      it('returns 400 for an id that is not a number and 404 for a missing task', async () => {
        await expect(TaskService.getTaskById(NaN, MEMBER_ID, Role.COLLABORATOR)).rejects.toMatchObject({
          statusCode: 400,
        });

        prismaMock.task.findUnique.mockResolvedValue(null);
        await expect(TaskService.getTaskById(999, MEMBER_ID, Role.COLLABORATOR)).rejects.toMatchObject({
          statusCode: 404,
        });
      });
    });

    describe('getAllTasks and filterTasks', () => {
      beforeEach(() => {
        prismaMock.task.findMany.mockResolvedValue([]);
      });

      it('limits non-admins to tasks in their own projects and leaves out deleted projects for everyone', async () => {
        await TaskService.getAllTasks(MEMBER_ID, Role.COLLABORATOR);
        await TaskService.getAllTasks(ADMIN_ID, Role.ADMIN);

        const [[memberQuery], [adminQuery]] = prismaMock.task.findMany.mock.calls;
        expect(memberQuery.where).toEqual({
          project: { isDeleted: false, members: { some: { userId: MEMBER_ID } } },
        });
        expect(adminQuery.where).toEqual({ project: { isDeleted: false } });
      });

      it('leaves out deleted projects when an admin filters tasks', async () => {
        await TaskService.filterTasks({ userId: ADMIN_ID, userRole: Role.ADMIN, status: 'TODO' });

        expect(prismaMock.task.findMany.mock.calls[0][0].where).toEqual({
          status: 'TODO',
          project: { isDeleted: false },
        });
      });

      it('builds the filter from the given status, priority, project and label', async () => {
        await TaskService.filterTasks({
          userId: MEMBER_ID,
          userRole: Role.COLLABORATOR,
          status: 'TODO',
          priority: 'HIGH',
          projectId: 1,
          labelId: 3,
        });

        expect(prismaMock.task.findMany.mock.calls[0][0].where).toEqual({
          status: 'TODO',
          priority: 'HIGH',
          projectId: 1,
          labels: { some: { labelId: 3 } },
          project: { isDeleted: false, members: { some: { userId: MEMBER_ID } } },
        });
      });

      it('rejects unknown status and priority values', async () => {
        await expect(
          TaskService.filterTasks({ userId: MEMBER_ID, userRole: Role.COLLABORATOR, status: 'DONE' })
        ).rejects.toMatchObject({ statusCode: 400 });
        await expect(
          TaskService.filterTasks({ userId: MEMBER_ID, userRole: Role.COLLABORATOR, priority: 'URGENT' })
        ).rejects.toMatchObject({ statusCode: 400 });
        expect(prismaMock.task.findMany).not.toHaveBeenCalled();
      });
    });

    describe('updateTask', () => {
      const input = (overrides = {}) => ({ taskId: 100, userId: PM_ID, userRole: Role.PROJECT_MANAGER, ...overrides });

      beforeEach(() => {
        prismaMock.task.update.mockImplementation(async ({ data }) => ({ ...TASK, ...data }));
      });

      it.each([Role.ADMIN, Role.COLLABORATOR])('does not allow %s to edit task details', async (role) => {
        await expect(TaskService.updateTask(input({ userRole: role }))).rejects.toMatchObject({ statusCode: 403 });
      });

      it('updates the details and notifies the other members and admins', async () => {
        const updated = await TaskService.updateTask(input({ title: ' New title ', priority: 'HIGH' }));

        expect(updated).toMatchObject({ title: 'New title', priority: 'HIGH' });
        expect(activityActions()).toEqual([ActivityType.UPDATED]);
        expect(notifications()).toEqual([`${MEMBER_ID}:TASK_UPDATED`, `${ADMIN_ID}:TASK_UPDATED`]);
      });

      it('replaces the assignees when a new list is given', async () => {
        await TaskService.updateTask(input({ assigneeIds: [MEMBER_ID] }));

        expect(prismaMock.taskAssignment.deleteMany).toHaveBeenCalledWith({ where: { taskId: 100 } });
        expect(prismaMock.taskAssignment.createMany.mock.calls[0][0].data).toEqual([{ taskId: 100, userId: MEMBER_ID }]);
        expect(activityActions()).toEqual([ActivityType.ASSIGNED, ActivityType.UPDATED]);
      });

      it('leaves the assignees alone when no list is given', async () => {
        await TaskService.updateTask(input({ title: 'New title' }));

        expect(prismaMock.taskAssignment.deleteMany).not.toHaveBeenCalled();
      });

      it.each([
        ['a title shorter than 3 characters', { title: 'ab' }],
        ['an unknown priority', { priority: 'URGENT' }],
        ['an invalid due date', { dueDate: 'soon' }],
      ])('rejects %s', async (_case, overrides) => {
        await expect(TaskService.updateTask(input(overrides))).rejects.toMatchObject({ statusCode: 400 });
        expect(prismaMock.task.update).not.toHaveBeenCalled();
      });

      it('blocks a manager outside the project', async () => {
        await expect(TaskService.updateTask(input({ userId: OUTSIDER_ID }))).rejects.toMatchObject({
          statusCode: 403,
        });
      });
    });

    describe('deleteTask', () => {
      beforeEach(() => {
        prismaMock.attachment.findMany.mockResolvedValue([]);
      });

      it('lets the project owner delete the task and notifies members and admins', async () => {
        await TaskService.deleteTask(100, PM_ID, Role.PROJECT_MANAGER);

        expect(prismaMock.task.delete).toHaveBeenCalledWith({ where: { id: 100 } });
        expect(notifications()).toEqual([`${MEMBER_ID}:ADMIN_UPDATE`, `${ADMIN_ID}:ADMIN_UPDATE`]);
      });

      it('deletes stored attachment files and still deletes the task if one file fails', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        const deleteFile = vi
          .spyOn(StorageService, 'deleteFile')
          .mockRejectedValueOnce(new Error('already gone'))
          .mockResolvedValueOnce(undefined);
        prismaMock.attachment.findMany.mockResolvedValue([
          { id: 1, storageKey: 'tasks/100/a.pdf', fileUrl: '' },
          { id: 2, storageKey: 'tasks/100/b.png', fileUrl: '' },
        ]);

        await TaskService.deleteTask(100, PM_ID, Role.PROJECT_MANAGER);

        expect(deleteFile.mock.calls).toEqual([['tasks/100/a.pdf'], ['tasks/100/b.png']]);
        expect(prismaMock.task.delete).toHaveBeenCalled();
      });

      it('only lets the project owner delete tasks', async () => {
        await expect(TaskService.deleteTask(100, MEMBER_ID, Role.PROJECT_MANAGER)).rejects.toMatchObject({
          statusCode: 403,
        });
        await expect(TaskService.deleteTask(100, PM_ID, Role.ADMIN)).rejects.toMatchObject({ statusCode: 403 });
        expect(prismaMock.task.delete).not.toHaveBeenCalled();
      });

      it('returns 404 for a missing task', async () => {
        prismaMock.task.findUnique.mockResolvedValue(null);

        await expect(TaskService.deleteTask(999, PM_ID, Role.PROJECT_MANAGER)).rejects.toMatchObject({
          statusCode: 404,
        });
      });
    });

    describe('updateTaskPriority', () => {
      it('lets a project manager in the project change the priority', async () => {
        prismaMock.task.update.mockResolvedValue({ ...TASK, priority: 'LOW' });

        await expect(
          TaskService.updateTaskPriority({ taskId: 100, priority: 'LOW', userId: PM_ID, userRole: Role.PROJECT_MANAGER })
        ).resolves.toMatchObject({ priority: 'LOW' });
        expect(prismaMock.taskActivity.create.mock.calls[0][0].data.description).toBe('Task priority changed to LOW');
      });

      it('blocks other roles, unknown priorities and managers outside the project', async () => {
        const change = (overrides: object) =>
          TaskService.updateTaskPriority({
            taskId: 100,
            priority: 'LOW',
            userId: PM_ID,
            userRole: Role.PROJECT_MANAGER,
            ...overrides,
          });

        await expect(change({ userRole: Role.COLLABORATOR })).rejects.toMatchObject({ statusCode: 403 });
        await expect(change({ priority: 'URGENT' })).rejects.toMatchObject({ statusCode: 400 });
        await expect(change({ userId: OUTSIDER_ID })).rejects.toMatchObject({ statusCode: 403 });
        expect(prismaMock.task.update).not.toHaveBeenCalled();
      });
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

    it('blocks admins because they have read-only access to tasks', async () => {
      await expect(
        TaskService.updateTaskStatus({ taskId: 100, status: 'TODO', userId: 1, userRole: Role.ADMIN })
      ).rejects.toMatchObject({ statusCode: 403 });
    });

    it('rejects an unknown status before loading the task', async () => {
      await expect(
        TaskService.updateTaskStatus({ taskId: 100, status: 'DONE', userId: ASSIGNED_USER, userRole: Role.COLLABORATOR })
      ).rejects.toMatchObject({ statusCode: 400 });
      expect(prismaMock.task.findUnique).not.toHaveBeenCalled();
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
