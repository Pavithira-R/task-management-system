import { beforeEach, describe, expect, it } from 'vitest';
import bcrypt from 'bcryptjs';
import { Role } from '@prisma/client';
import { DEMO_USERS, seedUsers } from '../../../prisma/seed-users';
import { prismaMock } from '../../helpers/prisma-mock';

const createdUsers = () => prismaMock.user.create.mock.calls.map(([{ data }]) => data);

describe('seedUsers', () => {
  beforeEach(() => {
    prismaMock.user.findUnique.mockResolvedValue(null);
    prismaMock.user.create.mockResolvedValue({});
  });

  describe('outside production', () => {
    it('creates the three demo accounts with their known passwords', async () => {
      await seedUsers(prismaMock as never, { NODE_ENV: 'development' });

      const users = createdUsers();
      expect(users.map((u) => [u.email, u.role])).toEqual([
        ['admin@gmail.com', Role.ADMIN],
        ['pm@gmail.com', Role.PROJECT_MANAGER],
        ['collab@gmail.com', Role.COLLABORATOR],
      ]);
      for (const [i, demo] of DEMO_USERS.entries()) {
        expect(await bcrypt.compare(demo.password, users[i].passwordHash)).toBe(true);
      }
    });

    it('never changes an account that already exists, so changed passwords are not reset', async () => {
      prismaMock.user.findUnique.mockImplementation(async ({ where }) =>
        where.email === 'admin@gmail.com' ? { id: 1, email: 'admin@gmail.com' } : null
      );

      const results = await seedUsers(prismaMock as never, { NODE_ENV: 'development' });

      expect(createdUsers().map((u) => u.email)).toEqual(['pm@gmail.com', 'collab@gmail.com']);
      expect(prismaMock.user.update).not.toHaveBeenCalled();
      expect(prismaMock.user.upsert).not.toHaveBeenCalled();
      expect(results[0]).toBe('admin@gmail.com already exists, left unchanged');
    });
  });

  describe('in production', () => {
    const production = { NODE_ENV: 'production', SEED_ADMIN_EMAIL: ' Owner@Company.com ', SEED_ADMIN_PASSWORD: 'Strong@Pass9' };

    it('creates only the admin from the settings, and no demo accounts', async () => {
      await seedUsers(prismaMock as never, production);

      const users = createdUsers();
      expect(users).toHaveLength(1);
      expect(users[0]).toMatchObject({ email: 'owner@company.com', role: Role.ADMIN, name: 'Administrator' });
      expect(await bcrypt.compare('Strong@Pass9', users[0].passwordHash)).toBe(true);
    });

    it('stops when the admin settings are missing', async () => {
      await expect(seedUsers(prismaMock as never, { NODE_ENV: 'production' })).rejects.toThrow(/SEED_ADMIN_EMAIL/);
      expect(prismaMock.user.create).not.toHaveBeenCalled();
    });

    it('stops when the admin password is too weak', async () => {
      await expect(
        seedUsers(prismaMock as never, { ...production, SEED_ADMIN_PASSWORD: 'password' })
      ).rejects.toThrow(/SEED_ADMIN_PASSWORD/);
      expect(prismaMock.user.create).not.toHaveBeenCalled();
    });
  });
});
