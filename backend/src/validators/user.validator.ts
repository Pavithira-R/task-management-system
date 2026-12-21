import { z } from 'zod';

export const createUserSchema = z.object({
  // Trim before validating, so surrounding spaces are removed instead of failing the checks
  name: z.string().trim().min(2, 'Name must be at least 2 characters'),
  email: z.string().trim().toLowerCase().email('Please provide a valid email address'),
  roleId: z.union([z.string(), z.number()]).transform((val) => Number(val)).refine((val) => [1, 2, 3].includes(val), {
    message: 'Invalid role ID provided',
  }),
});

export type CreateUserDto = z.infer<typeof createUserSchema>;
