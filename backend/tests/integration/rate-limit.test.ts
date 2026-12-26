import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { EmailService } from '../../src/services/email.service';
import { prismaMock } from '../helpers/prisma-mock';

/**
 * The limits keep their counts in memory inside the app, so each test loads a fresh copy of the
 * app. All requests come from the same test address.
 */
const freshApp = async () => {
  vi.resetModules();
  return (await import('../../src/app')).default;
};

const TOO_MANY = { success: false, message: 'Too many attempts. Please wait a few minutes and try again.' };

const send = async (count: number, makeRequest: () => request.Test) => {
  const statuses: number[] = [];
  for (let i = 0; i < count; i++) {
    statuses.push((await makeRequest()).status);
  }
  return statuses;
};

describe('rate limits on auth routes', () => {
  beforeEach(() => {
    vi.spyOn(EmailService, 'sendForgotPasswordEmail').mockResolvedValue(undefined as never);
  });

  it('blocks login after 10 failed attempts in a row', async () => {
    const app = await freshApp();
    prismaMock.user.findUnique.mockResolvedValue(null); // every login fails

    const statuses = await send(10, () =>
      request(app).post('/api/auth/login').send({ email: 'jane@example.com', password: 'Guess@123' })
    );
    const blocked = await request(app).post('/api/auth/login').send({ email: 'jane@example.com', password: 'x' });

    expect(statuses.every((status) => status === 401)).toBe(true);
    expect(blocked.status).toBe(429);
    expect(blocked.body).toEqual(TOO_MANY);
  });

  it('blocks reset-code guesses for one email after 5 wrong codes, while other emails still work', async () => {
    const app = await freshApp();
    prismaMock.user.findFirst.mockResolvedValue(null); // every code is wrong

    const guess = (email: string) => request(app).post('/api/auth/verify-otp').send({ email, otp: '000000' });

    const statuses = await send(5, () => guess('jane@example.com'));
    expect(statuses.every((status) => status === 400)).toBe(true);
    expect((await guess('Jane@Example.com')).status).toBe(429);
    expect((await guess('sam@example.com')).status).toBe(400);
  });

  it('counts wrong codes on verify-otp and reset-password together', async () => {
    const app = await freshApp();
    prismaMock.user.findFirst.mockResolvedValue(null);
    const body = { email: 'jane@example.com', otp: '000000', newPassword: 'Better@456' };

    await send(3, () => request(app).post('/api/auth/verify-otp').send(body));
    await send(2, () => request(app).post('/api/auth/reset-password').send(body));

    expect((await request(app).post('/api/auth/reset-password').send(body)).status).toBe(429);
  });

  it('limits reset-code requests from one address to 5 per 15 minutes', async () => {
    const app = await freshApp();
    prismaMock.user.findUnique.mockResolvedValue(null);

    const statuses = await send(6, () =>
      request(app).post('/api/auth/forgot-password').send({ email: 'jane@example.com' })
    );

    expect(statuses).toEqual([200, 200, 200, 200, 200, 429]);
  });

  it('limits access requests from one address to 5 per hour', async () => {
    const app = await freshApp();
    prismaMock.user.findUnique.mockResolvedValue({ id: 1 }); // "already registered" (409) is fine here

    const statuses = await send(6, () =>
      request(app).post('/api/auth/register').send({ name: 'Jane', email: 'jane@example.com' })
    );

    expect(statuses.slice(0, 5).every((status) => status !== 429)).toBe(true);
    expect(statuses[5]).toBe(429);
  });

  it('does not count successful logins', async () => {
    const app = await freshApp();
    const { AuthService } = await import('../../src/services/auth.service');
    vi.spyOn(AuthService, 'loginUser').mockResolvedValue({
      user: { id: 7, name: 'Jane', email: 'jane@example.com', role: 'COLLABORATOR', mustChangePassword: false },
      token: 'token',
      refreshToken: 'refresh',
    } as never);

    const statuses = await send(12, () =>
      request(app).post('/api/auth/login').send({ email: 'jane@example.com', password: 'Secret@123' })
    );

    expect(statuses.every((status) => status === 200)).toBe(true);
  });
});
