import { Role, UserStatus, type PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

/**
 * Creates the starting user accounts.
 *
 * - Development (any NODE_ENV except "production"): three demo accounts with known passwords,
 *   one per role, for trying the app locally.
 * - Production: no demo accounts. One admin is created from SEED_ADMIN_EMAIL and
 *   SEED_ADMIN_PASSWORD (and optionally SEED_ADMIN_NAME); the seed stops with an error if they
 *   are missing or the password is too weak.
 *
 * Accounts that already exist are never changed, so running the seed again cannot reset a
 * password that someone has since changed.
 */

type SeedUser = { name: string; email: string; password: string; role: Role };

export const DEMO_USERS: SeedUser[] = [
  { name: 'System Admin', email: 'admin@gmail.com', password: '@Admin1234', role: Role.ADMIN },
  { name: 'Project Manager', email: 'pm@gmail.com', password: '@Manager1234', role: Role.PROJECT_MANAGER },
  { name: 'Collaborator', email: 'collab@gmail.com', password: '@Collab1234', role: Role.COLLABORATOR },
];

// Same rules the app enforces for passwords
const PASSWORD_RULES = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,}$/;

type SeedEnv = Partial<Record<'NODE_ENV' | 'SEED_ADMIN_EMAIL' | 'SEED_ADMIN_PASSWORD' | 'SEED_ADMIN_NAME', string>>;

/** Creates the user unless the email is already taken. Returns true if it was created. */
const createIfMissing = async (prisma: Pick<PrismaClient, 'user'>, user: SeedUser): Promise<boolean> => {
  const existing = await prisma.user.findUnique({ where: { email: user.email } });
  if (existing) return false;

  await prisma.user.create({
    data: {
      name: user.name,
      email: user.email,
      passwordHash: await bcrypt.hash(user.password, 10),
      role: user.role,
      status: UserStatus.ACTIVE,
      mustChangePassword: false,
    },
  });
  return true;
};

/** Seeds the users for the given environment and returns one line per account describing what happened. */
export const seedUsers = async (prisma: Pick<PrismaClient, 'user'>, env: SeedEnv = process.env): Promise<string[]> => {
  const users: SeedUser[] = [];

  if (env.NODE_ENV === 'production') {
    const email = env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
    const password = env.SEED_ADMIN_PASSWORD ?? '';

    if (!email || !password) {
      throw new Error(
        'Production seed: set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD to create the first admin. ' +
          'Demo accounts are never created in production.'
      );
    }
    if (!PASSWORD_RULES.test(password)) {
      throw new Error(
        'Production seed: SEED_ADMIN_PASSWORD must be at least 8 characters long and contain an uppercase letter, ' +
          'a lowercase letter, a number and a special character (@$!%*?&).'
      );
    }
    users.push({ name: env.SEED_ADMIN_NAME?.trim() || 'Administrator', email, password, role: Role.ADMIN });
  } else {
    users.push(...DEMO_USERS);
  }

  const results: string[] = [];
  for (const user of users) {
    const created = await createIfMissing(prisma, user);
    results.push(created ? `Created ${user.role} ${user.email}` : `${user.email} already exists, left unchanged`);
  }
  return results;
};
