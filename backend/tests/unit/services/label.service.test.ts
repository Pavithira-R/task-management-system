import { beforeEach, describe, expect, it } from 'vitest';
import { Prisma, Role } from '@prisma/client';
import { LabelService } from '../../../src/services/label.service';
import { prismaMock } from '../../helpers/prisma-mock';

const OWNER_PM_ID = 2;
const MEMBER_PM_ID = 3;
const MEMBER_COLLABORATOR_ID = 4;
const OUTSIDER_ID = 9;

const PROJECT = { id: 5, ownerId: OWNER_PM_ID, isDeleted: false };
const LABEL = { id: 30, projectId: 5, name: 'Bug', color: '#E11D48' };

const duplicateNameError = () =>
  new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
    code: 'P2002',
    clientVersion: '5.22.0',
  });

describe('LabelService', () => {
  beforeEach(() => {
    prismaMock.project.findUnique.mockResolvedValue(PROJECT);
    prismaMock.projectMember.findFirst.mockImplementation(async ({ where }) =>
      [MEMBER_PM_ID, MEMBER_COLLABORATOR_ID].includes(where.userId) ? { projectId: 5, userId: where.userId } : null
    );
    prismaMock.label.findUnique.mockResolvedValue(LABEL);
    prismaMock.label.create.mockImplementation(async ({ data }) => ({ id: 31, color: '#118B95', ...data }));
    prismaMock.label.update.mockImplementation(async ({ data }) => ({ ...LABEL, ...data }));
    prismaMock.taskActivity.create.mockResolvedValue({});
  });

  describe('getProjectLabels', () => {
    it('returns labels to the project owner without a membership lookup', async () => {
      prismaMock.label.findMany.mockResolvedValue([LABEL]);

      expect(await LabelService.getProjectLabels(5, OWNER_PM_ID, Role.PROJECT_MANAGER)).toEqual([LABEL]);
      expect(prismaMock.projectMember.findFirst).not.toHaveBeenCalled();
    });

    it('returns labels to a collaborator in the project', async () => {
      prismaMock.label.findMany.mockResolvedValue([LABEL]);

      expect(await LabelService.getProjectLabels(5, MEMBER_COLLABORATOR_ID, Role.COLLABORATOR)).toEqual([LABEL]);
    });

    it('blocks users outside the project', async () => {
      await expect(LabelService.getProjectLabels(5, OUTSIDER_ID, Role.COLLABORATOR)).rejects.toMatchObject({
        statusCode: 403,
      });
    });

    it('treats a deleted project as not found', async () => {
      prismaMock.project.findUnique.mockResolvedValue({ ...PROJECT, isDeleted: true });

      await expect(LabelService.getProjectLabels(5, 1, Role.ADMIN)).rejects.toMatchObject({ statusCode: 404 });
    });
  });

  describe('createLabel', () => {
    it('creates a label with a trimmed name and an upper-case color', async () => {
      const label = await LabelService.createLabel(
        5,
        { name: '  Frontend ', color: '#a1b2c3' },
        MEMBER_PM_ID,
        Role.PROJECT_MANAGER
      );

      expect(prismaMock.label.create).toHaveBeenCalledWith({
        data: { name: 'Frontend', projectId: 5, color: '#A1B2C3' },
      });
      expect(label?.name).toBe('Frontend');
    });

    it('uses the default color when none is given', async () => {
      await LabelService.createLabel(5, { name: 'Docs' }, OWNER_PM_ID, Role.PROJECT_MANAGER);

      expect(prismaMock.label.create).toHaveBeenCalledWith({ data: { name: 'Docs', projectId: 5 } });
    });

    it.each([
      ['an empty name', { name: '  ' }],
      ['a name longer than 30 characters', { name: 'x'.repeat(31) }],
      ['a color that is not a 6-digit hex code', { name: 'Bug', color: 'red' }],
      ['a short hex color', { name: 'Bug', color: '#FFF' }],
    ])('rejects %s with 400', async (_case, input) => {
      await expect(LabelService.createLabel(5, input, OWNER_PM_ID, Role.PROJECT_MANAGER)).rejects.toMatchObject({
        statusCode: 400,
      });
    });

    it('returns 409 when the project already has a label with that name', async () => {
      prismaMock.label.create.mockRejectedValue(duplicateNameError());

      await expect(
        LabelService.createLabel(5, { name: 'Bug' }, OWNER_PM_ID, Role.PROJECT_MANAGER)
      ).rejects.toMatchObject({ statusCode: 409 });
    });

    it.each([
      ['a collaborator in the project', MEMBER_COLLABORATOR_ID, Role.COLLABORATOR],
      ['an admin', 1, Role.ADMIN],
      ['a project manager from another project', OUTSIDER_ID, Role.PROJECT_MANAGER],
    ])('does not let %s manage labels', async (_case, userId, role) => {
      await expect(LabelService.createLabel(5, { name: 'Bug' }, userId, role)).rejects.toMatchObject({
        statusCode: 403,
      });
      expect(prismaMock.label.create).not.toHaveBeenCalled();
    });
  });

  describe('updateLabel', () => {
    it('renames a label', async () => {
      const label = await LabelService.updateLabel(30, { name: 'Defect' }, OWNER_PM_ID, Role.PROJECT_MANAGER);

      expect(label?.name).toBe('Defect');
    });

    it('rejects an update with no fields', async () => {
      await expect(LabelService.updateLabel(30, {}, OWNER_PM_ID, Role.PROJECT_MANAGER)).rejects.toMatchObject({
        statusCode: 400,
      });
    });

    it('returns 404 when the label does not exist', async () => {
      prismaMock.label.findUnique.mockResolvedValue(null);

      await expect(
        LabelService.updateLabel(99, { name: 'x' }, OWNER_PM_ID, Role.PROJECT_MANAGER)
      ).rejects.toMatchObject({ statusCode: 404 });
    });
  });

  describe('deleteLabel', () => {
    it('lets a project manager in the project delete a label', async () => {
      await LabelService.deleteLabel(30, MEMBER_PM_ID, Role.PROJECT_MANAGER);

      expect(prismaMock.label.delete).toHaveBeenCalledWith({ where: { id: 30 } });
    });
  });

  describe('setTaskLabels', () => {
    beforeEach(() => {
      prismaMock.task.findUnique.mockResolvedValue({ id: 1, projectId: 5 });
    });

    it('replaces the task\'s labels in one transaction and logs the change', async () => {
      prismaMock.label.findMany.mockResolvedValue([
        { id: 30, name: 'Bug' },
        { id: 31, name: 'Urgent' },
      ]);

      await LabelService.setTaskLabels(1, [30, 31, 30], OWNER_PM_ID, Role.PROJECT_MANAGER);

      expect(prismaMock.$transaction).toHaveBeenCalledOnce();
      expect(prismaMock.taskLabel.deleteMany).toHaveBeenCalledWith({ where: { taskId: 1 } });
      expect(prismaMock.taskLabel.createMany).toHaveBeenCalledWith({
        data: [
          { taskId: 1, labelId: 30 },
          { taskId: 1, labelId: 31 },
        ],
      });
      expect(prismaMock.taskActivity.create.mock.calls[0][0].data.description).toBe('Labels set to: Bug, Urgent');
    });

    it('removes all labels when given an empty list', async () => {
      prismaMock.label.findMany.mockResolvedValue([]);

      await LabelService.setTaskLabels(1, [], OWNER_PM_ID, Role.PROJECT_MANAGER);

      expect(prismaMock.taskActivity.create.mock.calls[0][0].data.description).toBe('Removed all labels');
    });

    it('rejects labels that belong to a different project', async () => {
      prismaMock.label.findMany.mockResolvedValue([{ id: 30, name: 'Bug' }]); // label 77 not found in project 5

      await expect(
        LabelService.setTaskLabels(1, [30, 77], OWNER_PM_ID, Role.PROJECT_MANAGER)
      ).rejects.toMatchObject({ statusCode: 400 });
      expect(prismaMock.$transaction).not.toHaveBeenCalled();
    });

    it.each([
      ['not a list', 'abc'],
      ['a list with non-integer IDs', [1, 'two']],
    ])('rejects labelIds that are %s', async (_case, labelIds) => {
      await expect(
        LabelService.setTaskLabels(1, labelIds, OWNER_PM_ID, Role.PROJECT_MANAGER)
      ).rejects.toMatchObject({ statusCode: 400 });
    });
  });
});
