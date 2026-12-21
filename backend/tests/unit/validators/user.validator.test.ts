import { describe, expect, it } from 'vitest';
import { createUserSchema } from '../../../src/validators/user.validator';

describe('createUserSchema', () => {
  it('accepts a valid user and normalises the values', () => {
    const result = createUserSchema.parse({
      name: '  Pavi  ',
      email: '  Pavi@Example.COM ',
      roleId: '2',
    });

    expect(result).toEqual({ name: 'Pavi', email: 'pavi@example.com', roleId: 2 });
  });

  it('accepts the role ID as a number', () => {
    expect(createUserSchema.parse({ name: 'Raj', email: 'raj@example.com', roleId: 3 }).roleId).toBe(3);
  });

  it.each([
    ['a name shorter than 2 characters', { name: 'A', email: 'a@example.com', roleId: 1 }],
    ['a name that is too short once spaces are removed', { name: '  A  ', email: 'a@example.com', roleId: 1 }],
    ['an invalid email', { name: 'Raj', email: 'not-an-email', roleId: 1 }],
    ['an unknown role ID', { name: 'Raj', email: 'raj@example.com', roleId: 9 }],
    ['a missing email', { name: 'Raj', roleId: 1 }],
  ])('rejects %s', (_case, input) => {
    expect(createUserSchema.safeParse(input).success).toBe(false);
  });
});
