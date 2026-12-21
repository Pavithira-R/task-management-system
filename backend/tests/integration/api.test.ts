import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { Role } from '@prisma/client';
import app from '../../src/app';
import { generateAccessToken } from '../../src/utils/jwt';
import { prismaMock } from '../helpers/prisma-mock';

/**
 * Makes the auth middleware find an active user with this role,
 * and returns the Authorization header value for them.
 */
const loginAs = (role: Role, id = 1): string => {
  prismaMock.user.findUnique.mockImplementation(async ({ where }) =>
    where.id === id
      ? { id, email: `user${id}@example.com`, role, status: 'ACTIVE', mustChangePassword: false }
      : null
  );
  return `Bearer ${generateAccessToken({ userId: id })}`;
};

describe('API', () => {
  describe('GET /api/health', () => {
    it('reports that the server is running', async () => {
      const res = await request(app).get('/api/health');

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ success: true, message: 'Server is running' });
    });
  });

  describe('unknown routes', () => {
    it('respond with a JSON 404', async () => {
      const res = await request(app).get('/api/does-not-exist');

      expect(res.status).toBe(404);
      expect(res.body).toEqual({ success: false, message: 'Route /api/does-not-exist not found' });
    });
  });

  describe('authentication', () => {
    it.each(['/api/tasks', '/api/projects', '/api/search?q=report', '/api/notifications'])(
      'rejects GET %s without a token',
      async (path) => {
        const res = await request(app).get(path);

        expect(res.status).toBe(401);
        expect(res.body.success).toBe(false);
      }
    );

    it('rejects a request with an invalid token', async () => {
      const res = await request(app).get('/api/tasks').set('Authorization', 'Bearer invalid');

      expect(res.status).toBe(401);
    });
  });

  describe('role checks', () => {
    it('blocks non-admins from the admin user list', async () => {
      const res = await request(app).get('/api/admin/users').set('Authorization', loginAs(Role.PROJECT_MANAGER));

      expect(res.status).toBe(403);
    });

    it('blocks collaborators from creating labels', async () => {
      const res = await request(app)
        .post('/api/projects/5/labels')
        .set('Authorization', loginAs(Role.COLLABORATOR))
        .send({ name: 'Bug' });

      expect(res.status).toBe(403);
      expect(prismaMock.label.create).not.toHaveBeenCalled();
    });
  });

  describe('task checklist', () => {
    const ASSIGNEE_ID = 4;

    it('lets an assigned collaborator tick off a checklist item', async () => {
      const auth = loginAs(Role.COLLABORATOR, ASSIGNEE_ID);
      prismaMock.subtask.findUnique.mockResolvedValue({ id: 20, taskId: 1, title: 'Draft intro', isCompleted: false });
      prismaMock.task.findUnique.mockResolvedValue({ id: 1, projectId: 5 });
      prismaMock.taskAssignment.findUnique.mockResolvedValue({ taskId: 1, userId: ASSIGNEE_ID });
      prismaMock.subtask.update.mockImplementation(async ({ data }) => ({ id: 20, taskId: 1, title: 'Draft intro', ...data }));
      prismaMock.taskActivity.create.mockResolvedValue({});

      const res = await request(app).patch('/api/subtasks/20').set('Authorization', auth).send({ isCompleted: true });

      expect(res.status).toBe(200);
      expect(res.body.data.isCompleted).toBe(true);
    });

    it('returns 400 for an empty checklist item title', async () => {
      const auth = loginAs(Role.PROJECT_MANAGER, 2);
      prismaMock.task.findUnique.mockResolvedValue({ id: 1, projectId: 5 });
      prismaMock.projectMember.findFirst.mockResolvedValue({ projectId: 5, userId: 2 });

      const res = await request(app).post('/api/tasks/1/subtasks').set('Authorization', auth).send({ title: '  ' });

      expect(res.status).toBe(400);
      expect(res.body).toEqual({ success: false, message: 'Checklist item title cannot be empty' });
    });

    it('returns 400 for an item ID that is not a number', async () => {
      const res = await request(app)
        .patch('/api/subtasks/abc')
        .set('Authorization', loginAs(Role.PROJECT_MANAGER, 2))
        .send({ isCompleted: true });

      expect(res.status).toBe(400);
    });
  });
});
