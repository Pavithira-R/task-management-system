import { describe, expect, it } from 'vitest';
import { Role } from '@prisma/client';
import { ProjectService } from '../../../src/services/project.service';
import { prismaMock } from '../../helpers/prisma-mock';

describe('ProjectService', () => {
  describe('getAllProjects', () => {
    it('returns every non-deleted project to an admin without a membership filter', async () => {
      prismaMock.project.findMany.mockResolvedValue([{ id: 1, name: 'Admin visible project' }]);

      const projects = await ProjectService.getAllProjects(1, Role.ADMIN);

      expect(projects).toEqual([{ id: 1, name: 'Admin visible project' }]);
      const query = prismaMock.project.findMany.mock.calls[0][0];
      expect(query.where.isDeleted).toBe(false);
      expect(query.where.OR).toBeUndefined();
    });
  });

  describe('updateProject', () => {
    it('blocks a project manager who does not own the project', async () => {
      prismaMock.project.findUnique.mockResolvedValue({ id: 10, ownerId: 2, isDeleted: false });

      await expect(
        ProjectService.updateProject(10, { name: 'New Name' }, 3, Role.PROJECT_MANAGER)
      ).rejects.toMatchObject({ statusCode: 403 });
    });

    it('blocks admins because they have read-only access to projects', async () => {
      prismaMock.project.findUnique.mockResolvedValue({ id: 10, ownerId: 2, isDeleted: false });

      await expect(
        ProjectService.updateProject(10, { name: 'New Name' }, 2, Role.ADMIN)
      ).rejects.toMatchObject({ statusCode: 403 });
    });
  });
});
