import { vi, type Mock } from 'vitest';
import { Prisma } from '@prisma/client';

/**
 * In-memory stand-in for the Prisma client.
 *
 * Every model delegate (prismaMock.user, prismaMock.task, ...) is created on first
 * access, and every method on it (findUnique, create, ...) is a vi.fn() that returns
 * undefined until a test gives it a value:
 *
 *   prismaMock.task.findUnique.mockResolvedValue({ id: 1, projectId: 2 });
 *
 * The whole mock is reset before each test by tests/setup.ts.
 */

export type ModelMock = Record<string, Mock>;

export type PrismaMock = {
  [model: string]: ModelMock;
} & {
  $transaction: Mock;
  $connect: Mock;
  $disconnect: Mock;
};

// Delegate names as they appear on the client: "User" -> "user", "TaskLabel" -> "taskLabel"
const MODEL_NAMES = new Set(
  Object.values(Prisma.ModelName).map((name) => name.charAt(0).toLowerCase() + name.slice(1))
);

let models = new Map<string, ModelMock>();
let clientMethods: Record<string, Mock> = {};

const createModelMock = (): ModelMock =>
  new Proxy({} as ModelMock, {
    get(target, method) {
      if (typeof method !== 'string') return undefined;
      target[method] ??= vi.fn();
      return target[method];
    },
  });

const createClientMethods = (): Record<string, Mock> => ({
  // Supports both forms: prisma.$transaction([op1, op2]) and prisma.$transaction(async (tx) => ...)
  $transaction: vi.fn(async (arg: unknown) =>
    typeof arg === 'function' ? arg(prismaMock) : Promise.all(arg as Promise<unknown>[])
  ),
  $connect: vi.fn(),
  $disconnect: vi.fn(),
});

export const prismaMock = new Proxy({} as PrismaMock, {
  get(_target, prop) {
    if (typeof prop !== 'string') return undefined;
    if (prop in clientMethods) return clientMethods[prop];
    if (!MODEL_NAMES.has(prop)) return undefined;

    let model = models.get(prop);
    if (!model) {
      model = createModelMock();
      models.set(prop, model);
    }
    return model;
  },
});

export const resetPrismaMock = (): void => {
  models = new Map();
  clientMethods = createClientMethods();
};

resetPrismaMock();
