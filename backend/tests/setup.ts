import { beforeEach, vi } from 'vitest';
import { resetPrismaMock } from './helpers/prisma-mock';

// Replace the real Prisma client for every test file, so tests never touch a database.
vi.mock('../src/config/database', async () => {
  const { prismaMock } = await import('./helpers/prisma-mock');
  return {
    prisma: prismaMock,
    connectDatabase: vi.fn(),
  };
});

beforeEach(() => {
  resetPrismaMock();
});
