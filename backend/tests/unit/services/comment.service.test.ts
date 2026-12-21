import { beforeEach, describe, expect, it } from 'vitest';
import { Role } from '@prisma/client';
import { CommentService } from '../../../src/services/comment.service';
import { prismaMock } from '../../helpers/prisma-mock';

describe('CommentService', () => {
  describe('addComment', () => {
    it('does not allow admins to comment', async () => {
      await expect(CommentService.addComment(1, 'Test comment', 1, Role.ADMIN)).rejects.toMatchObject({
        statusCode: 403,
      });
    });
  });

  describe('deleteComment', () => {
    const AUTHOR_ID = 10;
    const PROJECT_OWNER_ID = 2;

    beforeEach(() => {
      prismaMock.comment.findUnique.mockResolvedValue({ id: 200, userId: AUTHOR_ID, taskId: 1 });
      prismaMock.task.findUnique.mockResolvedValue({ id: 1, projectId: 1 });
      prismaMock.project.findUnique.mockResolvedValue({ id: 1, ownerId: PROJECT_OWNER_ID });
      prismaMock.comment.delete.mockResolvedValue({});
      prismaMock.taskActivity.create.mockResolvedValue({});
    });

    it('does not allow admins to delete comments', async () => {
      await expect(CommentService.deleteComment(200, 1, Role.ADMIN)).rejects.toMatchObject({ statusCode: 403 });
    });

    it('does not allow a collaborator to delete someone else\'s comment', async () => {
      await expect(CommentService.deleteComment(200, 3, Role.COLLABORATOR)).rejects.toMatchObject({
        statusCode: 403,
      });
      expect(prismaMock.comment.delete).not.toHaveBeenCalled();
    });

    it('lets the author delete their own comment', async () => {
      await CommentService.deleteComment(200, AUTHOR_ID, Role.COLLABORATOR);

      expect(prismaMock.comment.delete).toHaveBeenCalled();
    });

    it('lets the project manager who owns the project delete any comment', async () => {
      await CommentService.deleteComment(200, PROJECT_OWNER_ID, Role.PROJECT_MANAGER);

      expect(prismaMock.comment.delete).toHaveBeenCalled();
    });
  });
});
