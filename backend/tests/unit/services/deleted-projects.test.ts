import { beforeEach, describe, expect, it } from 'vitest';
import { Role } from '@prisma/client';
import { AttachmentService } from '../../../src/services/attachment.service';
import { CommentService } from '../../../src/services/comment.service';
import { LabelService } from '../../../src/services/label.service';
import { SubtaskService } from '../../../src/services/subtask.service';
import { prismaMock } from '../../helpers/prisma-mock';

/**
 * Projects are soft-deleted, so their tasks are still in the database. Every task lookup must ask
 * only for tasks of projects that are not deleted; the database then returns nothing (null) for
 * a task of a deleted project, and the service answers 404.
 */

const PM_ID = 2;
const ONLY_ACTIVE_PROJECTS = { id: 100, project: { isDeleted: false } };

describe('content of deleted projects', () => {
  beforeEach(() => {
    prismaMock.task.findUnique.mockResolvedValue(null); // the task's project is deleted
    prismaMock.projectMember.findFirst.mockResolvedValue({ projectId: 1, userId: PM_ID });
  });

  it.each([
    ['adding a comment', () => CommentService.addComment(100, 'Hello', PM_ID, Role.PROJECT_MANAGER)],
    ['reading comments', () => CommentService.getCommentsForTask(100, PM_ID, Role.PROJECT_MANAGER)],
    ['reading the checklist', () => SubtaskService.getSubtasks(100, PM_ID, Role.PROJECT_MANAGER)],
    ['adding a checklist item', () => SubtaskService.addSubtask(100, 'Draft', PM_ID, Role.PROJECT_MANAGER)],
    ['setting task labels', () => LabelService.setTaskLabels(100, [1], PM_ID, Role.PROJECT_MANAGER)],
    ['reading task attachments', () => AttachmentService.getTaskAttachments(100, PM_ID, Role.PROJECT_MANAGER)],
    [
      'uploading a task attachment',
      () => AttachmentService.createAttachment(100, null, 'a.pdf', Buffer.from('x'), 1, 'application/pdf', PM_ID, Role.PROJECT_MANAGER),
    ],
  ])('%s on a task of a deleted project returns 404', async (_action, run) => {
    await expect(run()).rejects.toMatchObject({ statusCode: 404 });

    expect(prismaMock.task.findUnique.mock.calls[0][0].where).toEqual(ONLY_ACTIVE_PROJECTS);
  });

  describe('project attachments', () => {
    beforeEach(() => {
      prismaMock.project.findUnique.mockResolvedValue({ id: 1, ownerId: PM_ID, isDeleted: true });
    });

    it('cannot be read for a deleted project', async () => {
      await expect(AttachmentService.getProjectAttachments(1, PM_ID, Role.PROJECT_MANAGER)).rejects.toMatchObject({
        statusCode: 404,
      });
      expect(prismaMock.attachment.findMany).not.toHaveBeenCalled();
    });

    it('cannot be uploaded to a deleted project', async () => {
      await expect(
        AttachmentService.createAttachment(null, 1, 'a.pdf', Buffer.from('x'), 1, 'application/pdf', PM_ID, Role.PROJECT_MANAGER)
      ).rejects.toMatchObject({ statusCode: 404 });
      expect(prismaMock.attachment.create).not.toHaveBeenCalled();
    });
  });
});
