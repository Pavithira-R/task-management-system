import { beforeEach, describe, expect, it, vi } from 'vitest';
import bcrypt from 'bcryptjs';
import { Role, UserStatus } from '@prisma/client';
import {
  approveRegistrationRequest,
  getRegistrationRequests,
  rejectRegistrationRequest,
} from '../../../src/controllers/request.controller';
import { EmailService } from '../../../src/services/email.service';
import { SystemLogger } from '../../../src/utils/logger';
import { prismaMock } from '../../helpers/prisma-mock';
import { mockNext, mockRequest, mockResponse } from '../../helpers/http';

const PENDING_REQUEST = { id: 5, name: 'Jane Smith', email: 'jane@example.com', status: 'PENDING' };

// Same rules the login and password services enforce
const PASSWORD_RULES = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,}$/;

const errorPassedToNext = (next: ReturnType<typeof mockNext>) => next.mock.calls[0]?.[0];

describe('access request controller', () => {
  let sendOnboardingEmail: ReturnType<typeof vi.spyOn>;
  let sendEmail: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.spyOn(SystemLogger, 'log').mockResolvedValue(undefined);
    sendOnboardingEmail = vi.spyOn(EmailService, 'sendOnboardingEmail').mockResolvedValue(undefined as never);
    sendEmail = vi.spyOn(EmailService, 'sendEmail').mockResolvedValue(undefined as never);
    prismaMock.registrationRequest.findUnique.mockResolvedValue(PENDING_REQUEST);
    prismaMock.user.findUnique.mockResolvedValue(null);
    prismaMock.user.create.mockImplementation(async ({ data }) => ({ id: 20, ...data }));
  });

  describe('getRegistrationRequests', () => {
    it('lists requests newest first', async () => {
      prismaMock.registrationRequest.findMany.mockResolvedValue([PENDING_REQUEST]);
      const res = mockResponse();

      await getRegistrationRequests(mockRequest(), res, mockNext());

      expect(prismaMock.registrationRequest.findMany).toHaveBeenCalledWith({ orderBy: { createdAt: 'desc' } });
      expect(res.json).toHaveBeenCalledWith({ success: true, data: [PENDING_REQUEST] });
    });
  });

  describe('approveRegistrationRequest', () => {
    const approve = async (roleId: unknown = 3, id = '5') => {
      const res = mockResponse();
      const next = mockNext();
      await approveRegistrationRequest(mockRequest({ params: { id }, body: { roleId } }), res, next);
      return { res, next };
    };

    it('creates an active user who must change the temporary password, and marks the request approved', async () => {
      const { res } = await approve(3);

      const { data } = prismaMock.user.create.mock.calls[0][0];
      expect(data).toMatchObject({
        name: 'Jane Smith',
        email: 'jane@example.com',
        role: Role.COLLABORATOR,
        status: UserStatus.ACTIVE,
        mustChangePassword: true,
      });
      expect(prismaMock.registrationRequest.update).toHaveBeenCalledWith({
        where: { id: 5 },
        data: { status: 'APPROVED' },
      });
      expect(res.status).toHaveBeenCalledWith(200);
    });

    it('emails a temporary password that meets the password rules and matches the stored hash', async () => {
      await approve(3);

      const tempPassword = sendOnboardingEmail.mock.calls[0][3];
      expect(tempPassword).toMatch(PASSWORD_RULES);
      expect(sendOnboardingEmail).toHaveBeenCalledWith('Jane Smith', 'jane@example.com', Role.COLLABORATOR, tempPassword);
      const { passwordHash } = prismaMock.user.create.mock.calls[0][0].data;
      expect(await bcrypt.compare(tempPassword, passwordHash)).toBe(true);
    });

    it('makes the temporary password with a secure random generator, not Math.random', async () => {
      const mathRandom = vi.spyOn(Math, 'random');

      await approve(3);

      expect(mathRandom).not.toHaveBeenCalled();
    });

    it.each([
      [1, Role.ADMIN],
      ['2', Role.PROJECT_MANAGER],
      [3, Role.COLLABORATOR],
    ])('maps role id %s to %s', async (roleId, role) => {
      await approve(roleId);

      expect(prismaMock.user.create.mock.calls[0][0].data.role).toBe(role);
    });

    it('still approves the request when the onboarding email fails', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      sendOnboardingEmail.mockRejectedValue(new Error('SMTP down'));

      const { res, next } = await approve(3);
      await new Promise((resolve) => setImmediate(resolve)); // let the rejected email promise settle

      expect(res.status).toHaveBeenCalledWith(200);
      expect(next).not.toHaveBeenCalled();
    });

    it.each([
      ['the id is not a number', { id: 'abc' }, 400],
      ['no role is given', { roleId: null }, 400],
    ])('returns an error when %s', async (_case, { id = '5', roleId = 3 }, statusCode) => {
      const { next } = await approve(roleId, id);

      expect(errorPassedToNext(next)).toMatchObject({ statusCode });
      expect(prismaMock.user.create).not.toHaveBeenCalled();
    });

    it('returns 404 for an unknown request', async () => {
      prismaMock.registrationRequest.findUnique.mockResolvedValue(null);

      const { next } = await approve();

      expect(errorPassedToNext(next)).toMatchObject({ statusCode: 404 });
    });

    it('does not approve a request that was already handled', async () => {
      prismaMock.registrationRequest.findUnique.mockResolvedValue({ ...PENDING_REQUEST, status: 'REJECTED' });

      const { next } = await approve();

      expect(errorPassedToNext(next)).toMatchObject({ statusCode: 400 });
      expect(prismaMock.user.create).not.toHaveBeenCalled();
    });

    it('does not create a second account for an email that is already registered', async () => {
      prismaMock.user.findUnique.mockResolvedValue({ id: 3, email: 'jane@example.com' });

      const { next } = await approve();

      expect(errorPassedToNext(next)).toMatchObject({ statusCode: 409 });
      expect(prismaMock.user.create).not.toHaveBeenCalled();
    });
  });

  describe('rejectRegistrationRequest', () => {
    const reject = async (id = '5') => {
      const res = mockResponse();
      const next = mockNext();
      await rejectRegistrationRequest(mockRequest({ params: { id } }), res, next);
      return { res, next };
    };

    it('marks the request rejected and emails the person who asked', async () => {
      const { res } = await reject();

      expect(prismaMock.registrationRequest.update).toHaveBeenCalledWith({
        where: { id: 5 },
        data: { status: 'REJECTED' },
      });
      expect(sendEmail.mock.calls[0][0]).toMatchObject({ to: 'jane@example.com' });
      expect(res.status).toHaveBeenCalledWith(200);
    });

    it('shows the requested name as text in the email, so it cannot add links', async () => {
      prismaMock.registrationRequest.findUnique.mockResolvedValue({
        ...PENDING_REQUEST,
        name: 'Jane <a href="https://evil.example">Reset here</a>',
      });

      await reject();

      const { html } = sendEmail.mock.calls[0][0];
      expect(html).toContain('Jane &lt;a href=&quot;https://evil.example&quot;&gt;Reset here&lt;/a&gt;');
      expect(html).not.toContain('href="https://evil.example"');
    });

    it('does not reject a request that was already handled', async () => {
      prismaMock.registrationRequest.findUnique.mockResolvedValue({ ...PENDING_REQUEST, status: 'APPROVED' });

      const { next } = await reject();

      expect(errorPassedToNext(next)).toMatchObject({ statusCode: 400 });
      expect(prismaMock.registrationRequest.update).not.toHaveBeenCalled();
      expect(sendEmail).not.toHaveBeenCalled();
    });

    it('returns 400 for an id that is not a number and 404 for an unknown request', async () => {
      expect(errorPassedToNext((await reject('abc')).next)).toMatchObject({ statusCode: 400 });

      prismaMock.registrationRequest.findUnique.mockResolvedValue(null);
      expect(errorPassedToNext((await reject()).next)).toMatchObject({ statusCode: 404 });
    });
  });
});
