import { describe, expect, it, vi } from 'vitest';
import { PasswordService } from '../../../src/services/password.service';

// Same rules the login and password services enforce
const PASSWORD_RULES = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,}$/;

describe('PasswordService', () => {
  describe('generateTemporaryPassword', () => {
    it('meets the password rules', () => {
      for (let i = 0; i < 50; i++) {
        expect(PasswordService.generateTemporaryPassword()).toMatch(PASSWORD_RULES);
      }
    });

    it('contains 16 random characters, so it cannot be guessed', () => {
      const passwords = new Set(Array.from({ length: 200 }, () => PasswordService.generateTemporaryPassword()));

      expect(passwords.size).toBe(200);
      expect([...passwords][0]).toMatch(/^@Temp[0-9a-f]{16}1$/);
    });

    it('does not use Math.random, which is predictable', () => {
      const mathRandom = vi.spyOn(Math, 'random');

      PasswordService.generateTemporaryPassword();

      expect(mathRandom).not.toHaveBeenCalled();
    });
  });

  it('hashes passwords so they can be checked but not read back', async () => {
    const hash = await PasswordService.hashPassword('Secret@123');

    expect(hash).not.toContain('Secret@123');
    await expect(PasswordService.comparePassword('Secret@123', hash)).resolves.toBe(true);
    await expect(PasswordService.comparePassword('Wrong@123', hash)).resolves.toBe(false);
  });
});
