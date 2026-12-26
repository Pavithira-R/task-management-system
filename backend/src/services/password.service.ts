import bcrypt from 'bcryptjs';
import crypto from 'crypto';

export class PasswordService {
  /**
   * Generates a temporary password that meets the password rules.
   * Format: @Temp + 16 random hex characters (from a secure random source) + 1
   */
  public static generateTemporaryPassword(): string {
    return `@Temp${crypto.randomBytes(8).toString('hex')}1`;
  }

  /**
   * Hashes a plain text password using bcrypt.
   * @param password The plain text password
   * @returns The hashed password
   */
  public static async hashPassword(password: string): Promise<string> {
    const salt = await bcrypt.genSalt(10);
    return await bcrypt.hash(password, salt);
  }

  /**
   * Compares a plain text password with a hash.
   * @param password The plain text password
   * @param hash The hashed password
   * @returns True if they match, false otherwise
   */
  public static async comparePassword(password: string, hash: string): Promise<boolean> {
    return await bcrypt.compare(password, hash);
  }
}
