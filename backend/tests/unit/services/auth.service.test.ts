import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import bcrypt from 'bcryptjs';
import { Role, UserStatus } from '@prisma/client';
import { AuthService } from '../../../src/services/auth.service';
import { EmailService } from '../../../src/services/email.service';
import { generateRefreshToken, verifyToken } from '../../../src/utils/jwt';
import { prismaMock } from '../../helpers/prisma-mock';

const PASSWORD = 'Secret@123';
const NEW_PASSWORD = 'Better@456';
// Too short, no uppercase letter, no special character, no number
const WEAK_PASSWORDS = ['Sh@rt1', 'alllowercase@1', 'NoSpecialChar1', 'NoNumber@abc'];

let passwordHash: string;

const activeUser = () => ({
  id: 7,
  name: 'Jane Smith',
  email: 'jane@example.com',
  role: Role.COLLABORATOR,
  status: UserStatus.ACTIVE,
  passwordHash,
  mustChangePassword: false,
});

describe('AuthService', () => {
  beforeAll(async () => {
    // A low cost keeps the tests fast; bcrypt.compare reads the cost from the hash
    passwordHash = await bcrypt.hash(PASSWORD, 4);
  });

  beforeEach(() => {
    prismaMock.user.update.mockResolvedValue({});
  });

  describe('loginUser', () => {
    it('returns the user and tokens for a correct email and password', async () => {
      prismaMock.user.findUnique.mockResolvedValue(activeUser());

      const result = await AuthService.loginUser({ email: 'Jane@Example.com', password: PASSWORD });

      expect(prismaMock.user.findUnique).toHaveBeenCalledWith({ where: { email: 'jane@example.com' } });
      expect(result.user).toEqual({
        id: 7,
        name: 'Jane Smith',
        email: 'jane@example.com',
        role: Role.COLLABORATOR,
        mustChangePassword: false,
      });
      expect(verifyToken(result.token)).toMatchObject({ userId: 7, role: Role.COLLABORATOR });
      expect(result.refreshToken).toEqual(expect.any(String));
    });

    it('does not return the password hash', async () => {
      prismaMock.user.findUnique.mockResolvedValue(activeUser());

      const result = await AuthService.loginUser({ email: 'jane@example.com', password: PASSWORD });

      expect(JSON.stringify(result)).not.toContain(passwordHash);
    });

    it('gives the same error for an unknown email and a wrong password', async () => {
      prismaMock.user.findUnique.mockResolvedValueOnce(null).mockResolvedValueOnce(activeUser());

      const unknownEmail = AuthService.loginUser({ email: 'nobody@example.com', password: PASSWORD });
      await expect(unknownEmail).rejects.toMatchObject({ statusCode: 401, message: 'Invalid email or password' });

      const wrongPassword = AuthService.loginUser({ email: 'jane@example.com', password: 'Wrong@123' });
      await expect(wrongPassword).rejects.toMatchObject({ statusCode: 401, message: 'Invalid email or password' });
    });

    it('blocks deactivated accounts', async () => {
      prismaMock.user.findUnique.mockResolvedValue({ ...activeUser(), status: UserStatus.INACTIVE });

      await expect(AuthService.loginUser({ email: 'jane@example.com', password: PASSWORD })).rejects.toMatchObject({
        statusCode: 403,
      });
    });
  });

  describe('registerUser', () => {
    it('creates an active collaborator with a hashed password and lowercase email', async () => {
      prismaMock.user.findUnique.mockResolvedValue(null);
      prismaMock.user.create.mockImplementation(async ({ data }) => ({ id: 8, mustChangePassword: false, ...data }));

      const result = await AuthService.registerUser({ name: 'Sam', email: 'Sam@Example.com', password: PASSWORD });

      const { data } = prismaMock.user.create.mock.calls[0][0];
      expect(data).toMatchObject({ email: 'sam@example.com', role: Role.COLLABORATOR, status: UserStatus.ACTIVE });
      expect(data.passwordHash).not.toBe(PASSWORD);
      expect(await bcrypt.compare(PASSWORD, data.passwordHash)).toBe(true);
      expect(result.user.email).toBe('sam@example.com');
    });

    it.each(WEAK_PASSWORDS)('rejects the weak password "%s"', async (password) => {
      await expect(AuthService.registerUser({ name: 'Sam', email: 'sam@example.com', password })).rejects.toMatchObject({
        statusCode: 400,
      });
      expect(prismaMock.user.create).not.toHaveBeenCalled();
    });

    it('rejects an email that is already registered', async () => {
      prismaMock.user.findUnique.mockResolvedValue(activeUser());

      await expect(
        AuthService.registerUser({ name: 'Jane', email: 'jane@example.com', password: PASSWORD })
      ).rejects.toMatchObject({ statusCode: 409 });
    });
  });

  describe('changePassword', () => {
    it('saves a new hash when the current password is correct', async () => {
      prismaMock.user.findUnique.mockResolvedValue(activeUser());

      await AuthService.changePassword({ userId: 7, currentPassword: PASSWORD, newPassword: NEW_PASSWORD });

      const { where, data } = prismaMock.user.update.mock.calls[0][0];
      expect(where).toEqual({ id: 7 });
      expect(await bcrypt.compare(NEW_PASSWORD, data.passwordHash)).toBe(true);
    });

    it('rejects a wrong current password', async () => {
      prismaMock.user.findUnique.mockResolvedValue(activeUser());

      await expect(
        AuthService.changePassword({ userId: 7, currentPassword: 'Wrong@123', newPassword: NEW_PASSWORD })
      ).rejects.toMatchObject({ statusCode: 401 });
      expect(prismaMock.user.update).not.toHaveBeenCalled();
    });

    it('rejects a weak new password before looking up the user', async () => {
      await expect(
        AuthService.changePassword({ userId: 7, currentPassword: PASSWORD, newPassword: 'weak' })
      ).rejects.toMatchObject({ statusCode: 400 });
      expect(prismaMock.user.findUnique).not.toHaveBeenCalled();
    });
  });

  describe('forgotPassword', () => {
    it('stores a 6-digit code that expires in 10 minutes and emails it to the user', async () => {
      const sendEmail = vi.spyOn(EmailService, 'sendForgotPasswordEmail').mockResolvedValue(undefined as never);
      prismaMock.user.findUnique.mockResolvedValue(activeUser());
      const before = Date.now();

      await AuthService.forgotPassword('jane@example.com');

      const { where, data } = prismaMock.user.update.mock.calls[0][0];
      expect(where).toEqual({ id: 7 });
      expect(data.resetToken).toMatch(/^\d{6}$/);
      const expiresIn = data.resetTokenExpiry.getTime() - before;
      expect(expiresIn).toBeGreaterThan(9 * 60 * 1000);
      expect(expiresIn).toBeLessThanOrEqual(10 * 60 * 1000 + 1000);
      expect(sendEmail).toHaveBeenCalledWith('Jane Smith', 'jane@example.com', data.resetToken);
    });

    it.each([
      ['an unknown email', null],
      ['a deactivated account', { status: UserStatus.INACTIVE }],
    ])('quietly does nothing for %s', async (_case, user) => {
      const sendEmail = vi.spyOn(EmailService, 'sendForgotPasswordEmail').mockResolvedValue(undefined as never);
      prismaMock.user.findUnique.mockResolvedValue(user && { ...activeUser(), ...user });

      await expect(AuthService.forgotPassword('someone@example.com')).resolves.toBeUndefined();

      expect(prismaMock.user.update).not.toHaveBeenCalled();
      expect(sendEmail).not.toHaveBeenCalled();
    });

    it('requires an email', async () => {
      await expect(AuthService.forgotPassword('')).rejects.toMatchObject({ statusCode: 400 });
    });

    it('makes the code with a secure random generator, not Math.random', async () => {
      const mathRandom = vi.spyOn(Math, 'random');
      vi.spyOn(EmailService, 'sendForgotPasswordEmail').mockResolvedValue(undefined as never);
      prismaMock.user.findUnique.mockResolvedValue(activeUser());

      await AuthService.forgotPassword('jane@example.com');

      expect(mathRandom).not.toHaveBeenCalled();
    });

    it('does not return or log the code', async () => {
      const log = vi.spyOn(console, 'log').mockImplementation(() => {});
      vi.spyOn(EmailService, 'sendForgotPasswordEmail').mockResolvedValue(undefined as never);
      prismaMock.user.findUnique.mockResolvedValue(activeUser());

      const result = await AuthService.forgotPassword('jane@example.com');

      const code = prismaMock.user.update.mock.calls[0][0].data.resetToken;
      expect(result).toBeUndefined();
      expect(log.mock.calls.flat().join(' ')).not.toContain(code);
    });
  });

  describe('verifyOTP', () => {
    it('only accepts a code that matches and has not expired', async () => {
      prismaMock.user.findFirst.mockResolvedValue(activeUser());

      await expect(AuthService.verifyOTP('Jane@Example.com', '123456')).resolves.toBe(true);

      const { where } = prismaMock.user.findFirst.mock.calls[0][0];
      expect(where.email).toBe('jane@example.com');
      expect(where.resetToken).toBe('123456');
      expect(where.resetTokenExpiry.gt).toBeInstanceOf(Date);
    });

    it('rejects a wrong or expired code', async () => {
      prismaMock.user.findFirst.mockResolvedValue(null);

      await expect(AuthService.verifyOTP('jane@example.com', '000000')).rejects.toMatchObject({ statusCode: 400 });
    });
  });

  describe('resetPassword', () => {
    it('saves the new password and clears the code so it cannot be used again', async () => {
      prismaMock.user.findFirst.mockResolvedValue(activeUser());

      await AuthService.resetPassword({ email: 'jane@example.com', otp: '123456', newPassword: NEW_PASSWORD });

      const { data } = prismaMock.user.update.mock.calls[0][0];
      expect(data.resetToken).toBeNull();
      expect(data.resetTokenExpiry).toBeNull();
      expect(await bcrypt.compare(NEW_PASSWORD, data.passwordHash)).toBe(true);
    });

    it('rejects a wrong or expired code', async () => {
      prismaMock.user.findFirst.mockResolvedValue(null);

      await expect(
        AuthService.resetPassword({ email: 'jane@example.com', otp: '000000', newPassword: NEW_PASSWORD })
      ).rejects.toMatchObject({ statusCode: 400 });
      expect(prismaMock.user.update).not.toHaveBeenCalled();
    });

    it('rejects a weak new password', async () => {
      await expect(
        AuthService.resetPassword({ email: 'jane@example.com', otp: '123456', newPassword: 'weak' })
      ).rejects.toMatchObject({ statusCode: 400 });
      expect(prismaMock.user.findFirst).not.toHaveBeenCalled();
    });
  });

  describe('firstLoginReset', () => {
    it('replaces the temporary password and clears the must-change flag', async () => {
      prismaMock.user.findUnique.mockResolvedValue({ ...activeUser(), mustChangePassword: true });

      await AuthService.firstLoginReset({ userId: 7, temporaryPassword: PASSWORD, newPassword: NEW_PASSWORD });

      const { data } = prismaMock.user.update.mock.calls[0][0];
      expect(data.mustChangePassword).toBe(false);
      expect(await bcrypt.compare(NEW_PASSWORD, data.passwordHash)).toBe(true);
    });

    it('cannot be used again once the password has been changed', async () => {
      prismaMock.user.findUnique.mockResolvedValue(activeUser());

      await expect(
        AuthService.firstLoginReset({ userId: 7, temporaryPassword: PASSWORD, newPassword: NEW_PASSWORD })
      ).rejects.toMatchObject({ statusCode: 400 });
    });

    it('rejects a wrong temporary password', async () => {
      prismaMock.user.findUnique.mockResolvedValue({ ...activeUser(), mustChangePassword: true });

      await expect(
        AuthService.firstLoginReset({ userId: 7, temporaryPassword: 'Wrong@123', newPassword: NEW_PASSWORD })
      ).rejects.toMatchObject({ statusCode: 401 });
    });
  });

  describe('refreshSession', () => {
    it('issues a new access token for an active user', async () => {
      prismaMock.user.findUnique.mockResolvedValue(activeUser());

      const token = await AuthService.refreshSession(generateRefreshToken({ userId: 7 }));

      expect(verifyToken(token)).toMatchObject({ userId: 7, email: 'jane@example.com' });
    });

    it('rejects a token that is missing or not a valid refresh token', async () => {
      await expect(AuthService.refreshSession('')).rejects.toMatchObject({ statusCode: 401 });
      await expect(AuthService.refreshSession('not-a-token')).rejects.toMatchObject({ statusCode: 401 });
    });

    it('rejects users who were deleted or deactivated after logging in', async () => {
      const refreshToken = generateRefreshToken({ userId: 7 });

      prismaMock.user.findUnique.mockResolvedValueOnce(null);
      await expect(AuthService.refreshSession(refreshToken)).rejects.toMatchObject({ statusCode: 401 });

      prismaMock.user.findUnique.mockResolvedValueOnce({ ...activeUser(), status: UserStatus.INACTIVE });
      await expect(AuthService.refreshSession(refreshToken)).rejects.toMatchObject({ statusCode: 403 });
    });
  });
});
