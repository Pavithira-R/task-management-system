import { beforeEach, describe, expect, it } from 'vitest';
import { Role } from '@prisma/client';
import { SubtaskService } from '../../../src/services/subtask.service';
import { prismaMock } from '../../helpers/prisma-mock';

const TASK = { id: 1, projectId: 5, title: 'Write report' };
const SUBTASK = { id: 20, taskId: 1, title: 'Draft intro', isCompleted: false, position: 0 };

const PM_ID = 2;
const ASSIGNEE_ID = 4;
const OTHER_USER_ID = 9;

describe('SubtaskService', () => {
  beforeEach(() => {
    prismaMock.task.findUnique.mockResolvedValue(TASK);
    prismaMock.subtask.findUnique.mockResolvedValue(SUBTASK);
    prismaMock.projectMember.findFirst.mockImplementation(async ({ where }) =>
      [PM_ID, ASSIGNEE_ID].includes(where.userId) ? { projectId: 5, userId: where.userId } : null
    );
    prismaMock.taskAssignment.findUnique.mockImplementation(async ({ where }) =>
      where.taskId_userId.userId === ASSIGNEE_ID ? { taskId: 1, userId: ASSIGNEE_ID } : null
    );
    prismaMock.subtask.create.mockImplementation(async ({ data }) => ({ id: 21, isCompleted: false, ...data }));
    prismaMock.subtask.update.mockImplementation(async ({ data }) => ({ ...SUBTASK, ...data }));
    prismaMock.taskActivity.create.mockResolvedValue({});
  });

  describe('getSubtasks', () => {
    it('returns the checklist to a project member, ordered by position', async () => {
      prismaMock.subtask.findMany.mockResolvedValue([SUBTASK]);

      const subtasks = await SubtaskService.getSubtasks(1, ASSIGNEE_ID, Role.COLLABORATOR);

      expect(subtasks).toEqual([SUBTASK]);
      expect(prismaMock.subtask.findMany.mock.calls[0][0].orderBy[0]).toEqual({ position: 'asc' });
    });

    it('lets admins view any checklist', async () => {
      prismaMock.subtask.findMany.mockResolvedValue([]);

      await SubtaskService.getSubtasks(1, 1, Role.ADMIN);

      expect(prismaMock.projectMember.findFirst).not.toHaveBeenCalled();
    });

    it('blocks users who are not in the project', async () => {
      await expect(SubtaskService.getSubtasks(1, OTHER_USER_ID, Role.COLLABORATOR)).rejects.toMatchObject({
        statusCode: 403,
      });
    });

    it('returns 404 when the task does not exist', async () => {
      prismaMock.task.findUnique.mockResolvedValue(null);

      await expect(SubtaskService.getSubtasks(99, PM_ID, Role.PROJECT_MANAGER)).rejects.toMatchObject({
        statusCode: 404,
      });
    });
  });

  describe('addSubtask', () => {
    it('adds the item after the last one and logs the activity', async () => {
      prismaMock.subtask.findFirst.mockResolvedValue({ ...SUBTASK, position: 3 });

      const created = await SubtaskService.addSubtask(1, '  Add charts  ', PM_ID, Role.PROJECT_MANAGER);

      expect(created).toMatchObject({ title: 'Add charts', taskId: 1, position: 4 });
      expect(prismaMock.taskActivity.create).toHaveBeenCalledOnce();
    });

    it('starts at position 0 on an empty checklist', async () => {
      prismaMock.subtask.findFirst.mockResolvedValue(null);

      const created = await SubtaskService.addSubtask(1, 'First item', ASSIGNEE_ID, Role.COLLABORATOR);

      expect(created.position).toBe(0);
    });

    it.each([
      ['an empty title', '   '],
      ['a title that is not text', 42],
      ['a title longer than 200 characters', 'x'.repeat(201)],
    ])('rejects %s with 400', async (_case, title) => {
      await expect(SubtaskService.addSubtask(1, title, PM_ID, Role.PROJECT_MANAGER)).rejects.toMatchObject({
        statusCode: 400,
      });
      expect(prismaMock.subtask.create).not.toHaveBeenCalled();
    });

    it('does not allow admins to change checklists', async () => {
      await expect(SubtaskService.addSubtask(1, 'Item', 1, Role.ADMIN)).rejects.toMatchObject({ statusCode: 403 });
    });

    it('does not allow a collaborator who is not assigned to the task', async () => {
      await expect(
        SubtaskService.addSubtask(1, 'Item', OTHER_USER_ID, Role.COLLABORATOR)
      ).rejects.toMatchObject({ statusCode: 403 });
    });

    it('does not allow a project manager from another project', async () => {
      await expect(
        SubtaskService.addSubtask(1, 'Item', OTHER_USER_ID, Role.PROJECT_MANAGER)
      ).rejects.toMatchObject({ statusCode: 403 });
    });
  });

  describe('updateSubtask', () => {
    it('marks an item complete, sets completedAt and logs it', async () => {
      const updated = await SubtaskService.updateSubtask(20, { isCompleted: true }, ASSIGNEE_ID, Role.COLLABORATOR);

      expect(updated.isCompleted).toBe(true);
      expect(prismaMock.subtask.update.mock.calls[0][0].data.completedAt).toBeInstanceOf(Date);
      expect(prismaMock.taskActivity.create.mock.calls[0][0].data.description).toBe(
        'Completed checklist item: "Draft intro"'
      );
    });

    it('clears completedAt when an item is reopened', async () => {
      prismaMock.subtask.findUnique.mockResolvedValue({ ...SUBTASK, isCompleted: true });

      await SubtaskService.updateSubtask(20, { isCompleted: false }, ASSIGNEE_ID, Role.COLLABORATOR);

      expect(prismaMock.subtask.update.mock.calls[0][0].data.completedAt).toBeNull();
    });

    it('does not log activity when nothing actually changed', async () => {
      await SubtaskService.updateSubtask(20, { isCompleted: false }, ASSIGNEE_ID, Role.COLLABORATOR);

      expect(prismaMock.taskActivity.create).not.toHaveBeenCalled();
    });

    it('rejects an update with no fields', async () => {
      await expect(SubtaskService.updateSubtask(20, {}, PM_ID, Role.PROJECT_MANAGER)).rejects.toMatchObject({
        statusCode: 400,
      });
    });

    it('rejects isCompleted values that are not true or false', async () => {
      await expect(
        SubtaskService.updateSubtask(20, { isCompleted: 'yes' as unknown as boolean }, PM_ID, Role.PROJECT_MANAGER)
      ).rejects.toMatchObject({ statusCode: 400 });
    });

    it('returns 404 when the item does not exist', async () => {
      prismaMock.subtask.findUnique.mockResolvedValue(null);

      await expect(
        SubtaskService.updateSubtask(99, { title: 'x' }, PM_ID, Role.PROJECT_MANAGER)
      ).rejects.toMatchObject({ statusCode: 404 });
    });
  });

  describe('deleteSubtask', () => {
    it('deletes the item and logs the removal', async () => {
      await SubtaskService.deleteSubtask(20, PM_ID, Role.PROJECT_MANAGER);

      expect(prismaMock.subtask.delete).toHaveBeenCalledWith({ where: { id: 20 } });
      expect(prismaMock.taskActivity.create.mock.calls[0][0].data.description).toBe(
        'Removed checklist item: "Draft intro"'
      );
    });

    it('does not let an unassigned collaborator delete items', async () => {
      await expect(SubtaskService.deleteSubtask(20, OTHER_USER_ID, Role.COLLABORATOR)).rejects.toMatchObject({
        statusCode: 403,
      });
      expect(prismaMock.subtask.delete).not.toHaveBeenCalled();
    });
  });
});
