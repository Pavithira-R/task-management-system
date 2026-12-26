import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ProjectRole, ProjectStatus, Role } from '@prisma/client';
import { ProjectService } from '../../../src/services/project.service';
import { SocketService } from '../../../src/services/socket.service';
import { prismaMock } from '../../helpers/prisma-mock';

const ADMIN_ID = 1;
const OWNER_ID = 2;
const MEMBER_ID = 4;
const OUTSIDER_ID = 9;

const PROJECT = { id: 10, name: 'Website', ownerId: OWNER_ID, isDeleted: false };

const daysFromNow = (days: number) => new Date(Date.now() + days * 24 * 60 * 60 * 1000);

describe('ProjectService', () => {
  let sendNotification: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    sendNotification = vi.spyOn(SocketService, 'sendNotification').mockResolvedValue(undefined as never);
    vi.spyOn(SocketService, 'broadcastToProject').mockImplementation(() => {});
    prismaMock.project.findUnique.mockResolvedValue(PROJECT);
    prismaMock.user.findMany.mockResolvedValue([{ id: ADMIN_ID }]);
  });

  const notifiedUsers = () => sendNotification.mock.calls.map(([userId]) => userId);

  describe('createProject', () => {
    beforeEach(() => {
      prismaMock.project.create.mockImplementation(async ({ data }) => ({ id: 11, ...data }));
    });

    it('creates an active project and adds the creator as its project manager', async () => {
      const project = await ProjectService.createProject({ name: '  Mobile App ', ownerId: OWNER_ID });

      expect(project).toMatchObject({ id: 11, name: 'Mobile App', status: ProjectStatus.ACTIVE });
      expect(prismaMock.projectMember.create).toHaveBeenCalledWith({
        data: { projectId: 11, userId: OWNER_ID, role: ProjectRole.PROJECT_MANAGER },
      });
      expect(notifiedUsers()).toEqual([ADMIN_ID]);
    });

    it.each(['', 'ab', '   ab  '])('rejects the too-short name "%s"', async (name) => {
      await expect(ProjectService.createProject({ name, ownerId: OWNER_ID })).rejects.toMatchObject({
        statusCode: 400,
      });
      expect(prismaMock.project.create).not.toHaveBeenCalled();
    });

    it('still creates the project when notifying admins fails', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      prismaMock.user.findMany.mockRejectedValue(new Error('database busy'));

      await expect(ProjectService.createProject({ name: 'Mobile App', ownerId: OWNER_ID })).resolves.toMatchObject({
        id: 11,
      });
    });
  });

  describe('getAllProjects', () => {
    it('returns every non-deleted project to an admin without a membership filter', async () => {
      prismaMock.project.findMany.mockResolvedValue([{ id: 1, name: 'Admin visible project' }]);

      const projects = await ProjectService.getAllProjects(ADMIN_ID, Role.ADMIN);

      expect(projects).toEqual([{ id: 1, name: 'Admin visible project' }]);
      const query = prismaMock.project.findMany.mock.calls[0][0];
      expect(query.where.isDeleted).toBe(false);
      expect(query.where.OR).toBeUndefined();
    });

    it.each([
      ['collaborator', MEMBER_ID, Role.COLLABORATOR],
      ['project manager', OWNER_ID, Role.PROJECT_MANAGER],
    ])('only returns owned or joined projects to a %s', async (_role, userId, role) => {
      prismaMock.project.findMany.mockResolvedValue([]);

      await ProjectService.getAllProjects(userId, role);

      const { where } = prismaMock.project.findMany.mock.calls[0][0];
      expect(where.isDeleted).toBe(false);
      expect(where.OR).toEqual([{ ownerId: userId }, { members: { some: { userId } } }]);
    });
  });

  describe('getProjectById', () => {
    const projectWithTasks = (tasks: object[]) => ({
      ...PROJECT,
      description: null,
      status: ProjectStatus.ACTIVE,
      members: [{ userId: OWNER_ID }, { userId: MEMBER_ID }],
      tasks,
    });

    it('calculates task counts, overdue tasks and the completion percentage', async () => {
      prismaMock.project.findFirst.mockResolvedValue(
        projectWithTasks([
          { status: 'COMPLETED', dueDate: daysFromNow(-3) }, // done late: not overdue
          { status: 'IN_PROGRESS', dueDate: daysFromNow(-1) }, // overdue
          { status: 'TODO', dueDate: daysFromNow(5) },
          { status: 'TODO', dueDate: null },
        ])
      );

      const { analytics } = await ProjectService.getProjectById(10, MEMBER_ID, Role.COLLABORATOR);

      expect(analytics).toEqual({
        totalTasks: 4,
        completedTasks: 1,
        inProgressTasks: 1,
        pendingTasks: 2,
        overdueTasks: 1,
        completionPercentage: 25,
      });
    });

    it('reports 0% for a project without tasks', async () => {
      prismaMock.project.findFirst.mockResolvedValue(projectWithTasks([]));

      const { analytics } = await ProjectService.getProjectById(10, OWNER_ID, Role.PROJECT_MANAGER);

      expect(analytics.completionPercentage).toBe(0);
    });

    it('lets admins open any project but blocks users outside it', async () => {
      prismaMock.project.findFirst.mockResolvedValue(projectWithTasks([]));

      await expect(ProjectService.getProjectById(10, ADMIN_ID, Role.ADMIN)).resolves.toBeDefined();
      await expect(ProjectService.getProjectById(10, OUTSIDER_ID, Role.PROJECT_MANAGER)).rejects.toMatchObject({
        statusCode: 403,
      });
    });

    it('returns 404 for a missing or deleted project', async () => {
      prismaMock.project.findFirst.mockResolvedValue(null);

      await expect(ProjectService.getProjectById(10, OWNER_ID, Role.PROJECT_MANAGER)).rejects.toMatchObject({
        statusCode: 404,
      });
      expect(prismaMock.project.findFirst.mock.calls[0][0].where).toEqual({ id: 10, isDeleted: false });
    });
  });

  describe('updateProject', () => {
    beforeEach(() => {
      prismaMock.project.update.mockImplementation(async ({ data }) => ({ ...PROJECT, ...data }));
      prismaMock.projectMember.findMany.mockResolvedValue([{ userId: OWNER_ID }, { userId: MEMBER_ID }]);
    });

    it('lets the owner update the project and notifies the other members', async () => {
      const updated = await ProjectService.updateProject(
        10,
        { name: ' Website v2 ', status: ProjectStatus.COMPLETED },
        OWNER_ID,
        Role.PROJECT_MANAGER
      );

      expect(updated.name).toBe('Website v2');
      expect(notifiedUsers()).toEqual([MEMBER_ID]);
      expect(sendNotification.mock.calls[0][1].message).toBe('Project "Website v2" was marked as completed');
    });

    it('blocks a project manager who does not own the project', async () => {
      await expect(
        ProjectService.updateProject(10, { name: 'New Name' }, 3, Role.PROJECT_MANAGER)
      ).rejects.toMatchObject({ statusCode: 403 });
    });

    it('blocks admins because they have read-only access to projects', async () => {
      await expect(
        ProjectService.updateProject(10, { name: 'New Name' }, OWNER_ID, Role.ADMIN)
      ).rejects.toMatchObject({ statusCode: 403 });
    });

    it('rejects a name that is too short', async () => {
      await expect(
        ProjectService.updateProject(10, { name: 'ab' }, OWNER_ID, Role.PROJECT_MANAGER)
      ).rejects.toMatchObject({ statusCode: 400 });
      expect(prismaMock.project.update).not.toHaveBeenCalled();
    });

    it('returns 404 for a deleted project', async () => {
      prismaMock.project.findUnique.mockResolvedValue({ ...PROJECT, isDeleted: true });

      await expect(
        ProjectService.updateProject(10, { name: 'New Name' }, OWNER_ID, Role.PROJECT_MANAGER)
      ).rejects.toMatchObject({ statusCode: 404 });
    });
  });

  describe('deleteProject', () => {
    it('soft-deletes the project so its history is kept', async () => {
      await ProjectService.deleteProject(10, OWNER_ID, Role.PROJECT_MANAGER);

      expect(prismaMock.project.update).toHaveBeenCalledWith({ where: { id: 10 }, data: { isDeleted: true } });
      expect(prismaMock.project.delete).not.toHaveBeenCalled();
      expect(notifiedUsers()).toEqual([ADMIN_ID]);
    });

    it('only lets the owner delete the project', async () => {
      await expect(ProjectService.deleteProject(10, MEMBER_ID, Role.PROJECT_MANAGER)).rejects.toMatchObject({
        statusCode: 403,
      });
      await expect(ProjectService.deleteProject(10, OWNER_ID, Role.ADMIN)).rejects.toMatchObject({
        statusCode: 403,
      });
      expect(prismaMock.project.update).not.toHaveBeenCalled();
    });
  });

  describe('addProjectMember', () => {
    beforeEach(() => {
      prismaMock.user.findUnique.mockResolvedValue({ id: MEMBER_ID, name: 'Sam' });
      prismaMock.projectMember.upsert.mockImplementation(async ({ create }) => ({ id: 30, ...create }));
      prismaMock.projectMember.findMany.mockResolvedValue([{ userId: OWNER_ID }, { userId: MEMBER_ID }, { userId: 6 }]);
      prismaMock.message.create.mockResolvedValue({ id: 1 });
    });

    it('adds the user, tells them and the rest of the team, and posts a welcome message', async () => {
      const member = await ProjectService.addProjectMember(
        10,
        MEMBER_ID,
        ProjectRole.COLLABORATOR,
        OWNER_ID,
        Role.PROJECT_MANAGER
      );

      expect(member).toMatchObject({ projectId: 10, userId: MEMBER_ID, role: ProjectRole.COLLABORATOR });
      expect(notifiedUsers()).toEqual([MEMBER_ID, 6]);
      expect(prismaMock.message.create.mock.calls[0][0].data.content).toContain('Sam');
      expect(SocketService.broadcastToProject).toHaveBeenCalledWith(10, 'receiveMessage', { id: 1 });
    });

    it('returns 404 when the user to add does not exist', async () => {
      prismaMock.user.findUnique.mockResolvedValue(null);

      await expect(
        ProjectService.addProjectMember(10, 99, ProjectRole.COLLABORATOR, OWNER_ID, Role.PROJECT_MANAGER)
      ).rejects.toMatchObject({ statusCode: 404 });
      expect(prismaMock.projectMember.upsert).not.toHaveBeenCalled();
    });

    it('only lets the owner manage members', async () => {
      await expect(
        ProjectService.addProjectMember(10, 6, ProjectRole.COLLABORATOR, MEMBER_ID, Role.PROJECT_MANAGER)
      ).rejects.toMatchObject({ statusCode: 403 });
    });
  });

  describe('removeProjectMember', () => {
    beforeEach(() => {
      prismaMock.projectMember.findFirst.mockResolvedValue({ id: 30, userId: MEMBER_ID, user: { name: 'Sam' } });
      prismaMock.projectMember.delete.mockResolvedValue({ id: 30, userId: MEMBER_ID });
      prismaMock.projectMember.findMany.mockResolvedValue([{ userId: OWNER_ID }, { userId: 6 }]);
      prismaMock.message.create.mockResolvedValue({ id: 2 });
    });

    it('removes the member and tells them and the remaining team', async () => {
      await ProjectService.removeProjectMember(10, 30, OWNER_ID, Role.PROJECT_MANAGER);

      expect(prismaMock.projectMember.delete).toHaveBeenCalledWith({ where: { id: 30 } });
      expect(notifiedUsers()).toEqual([MEMBER_ID, 6]);
    });

    it('does not allow removing the project owner', async () => {
      prismaMock.projectMember.findFirst.mockResolvedValue({ id: 31, userId: OWNER_ID, user: { name: 'Owner' } });

      await expect(
        ProjectService.removeProjectMember(10, 31, OWNER_ID, Role.PROJECT_MANAGER)
      ).rejects.toMatchObject({ statusCode: 400 });
      expect(prismaMock.projectMember.delete).not.toHaveBeenCalled();
    });

    it('returns 404 when the member is not in this project', async () => {
      prismaMock.projectMember.findFirst.mockResolvedValue(null);

      await expect(
        ProjectService.removeProjectMember(10, 30, OWNER_ID, Role.PROJECT_MANAGER)
      ).rejects.toMatchObject({ statusCode: 404 });
      expect(prismaMock.projectMember.findFirst.mock.calls[0][0].where).toEqual({ id: 30, projectId: 10 });
    });
  });

  describe('getProjectTasks', () => {
    it('returns the tasks to a member, newest first', async () => {
      prismaMock.project.findUnique.mockResolvedValue({ ...PROJECT, members: [{ userId: MEMBER_ID }] });
      prismaMock.task.findMany.mockResolvedValue([{ id: 1 }]);

      await expect(ProjectService.getProjectTasks(10, MEMBER_ID, Role.COLLABORATOR)).resolves.toEqual([{ id: 1 }]);
      expect(prismaMock.task.findMany.mock.calls[0][0].orderBy).toEqual({ createdAt: 'desc' });
    });

    it('blocks users outside the project', async () => {
      prismaMock.project.findUnique.mockResolvedValue({ ...PROJECT, members: [{ userId: MEMBER_ID }] });

      await expect(ProjectService.getProjectTasks(10, OUTSIDER_ID, Role.COLLABORATOR)).rejects.toMatchObject({
        statusCode: 403,
      });
    });
  });
});
