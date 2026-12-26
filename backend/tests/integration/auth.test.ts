import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { UserStatus } from '@prisma/client';
import app from '../../src/app';
import { EmailService } from '../../src/services/email.service';
import { prismaMock } from '../helpers/prisma-mock';

const USER = { id: 7, name: 'Jane Smith', email: 'jane@example.com', status: UserStatus.ACTIVE };

describe('password reset API', () => {
  beforeEach(() => {
    vi.spyOn(EmailService, 'sendForgotPasswordEmail').mockResolvedValue(undefined as never);
    prismaMock.user.update.mockResolvedValue({});
  });

  describe('POST /api/auth/forgot-password', () => {
    it('only sends the reset code by email, never in the response', async () => {
      prismaMock.user.findUnique.mockResolvedValue(USER);

      const res = await request(app).post('/api/auth/forgot-password').send({ email: 'jane@example.com' });

      const code = prismaMock.user.update.mock.calls[0][0].data.resetToken;
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ success: true, message: 'Password reset instructions sent successfully' });
      expect(res.text).not.toContain(code);
      expect(EmailService.sendForgotPasswordEmail).toHaveBeenCalledWith('Jane Smith', 'jane@example.com', code);
    });

    it('gives the same reply for an email without an account', async () => {
      prismaMock.user.findUnique.mockResolvedValueOnce(USER).mockResolvedValueOnce(null);

      const known = await request(app).post('/api/auth/forgot-password').send({ email: 'jane@example.com' });
      const unknown = await request(app).post('/api/auth/forgot-password').send({ email: 'nobody@example.com' });

      expect(unknown.status).toBe(known.status);
      expect(unknown.body).toEqual(known.body);
    });
  });
});
