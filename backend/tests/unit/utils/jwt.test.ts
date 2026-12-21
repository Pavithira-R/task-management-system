import { describe, expect, it } from 'vitest';
import jwt from 'jsonwebtoken';
import {
  generateAccessToken,
  generateRefreshToken,
  generateToken,
  verifyRefreshToken,
  verifyToken,
} from '../../../src/utils/jwt';

const payload = { userId: 7, email: 'pm@example.com', role: 'PROJECT_MANAGER' };

const lifetimeInSeconds = (token: string): number => {
  const { iat, exp } = jwt.decode(token) as { iat: number; exp: number };
  return exp - iat;
};

describe('JWT utilities', () => {
  it('creates an access token that verifies and keeps the payload', () => {
    const decoded = verifyToken(generateAccessToken(payload));

    expect(decoded).toMatchObject(payload);
  });

  it('gives access tokens 15 minutes, session tokens 1 day and refresh tokens 7 days', () => {
    expect(lifetimeInSeconds(generateAccessToken(payload))).toBe(15 * 60);
    expect(lifetimeInSeconds(generateToken(payload))).toBe(24 * 60 * 60);
    expect(lifetimeInSeconds(generateRefreshToken(payload))).toBe(7 * 24 * 60 * 60);
  });

  it('signs refresh tokens with a different secret than access tokens', () => {
    const refreshToken = generateRefreshToken(payload);

    expect(verifyRefreshToken(refreshToken)).toMatchObject(payload);
    expect(() => verifyToken(refreshToken)).toThrow();
  });

  it('rejects a token that was changed after signing', () => {
    const token = generateAccessToken(payload);
    const [header, body, signature] = token.split('.');
    const forgedBody = Buffer.from(JSON.stringify({ ...payload, role: 'ADMIN' })).toString('base64url');

    expect(() => verifyToken(`${header}.${forgedBody}.${signature}`)).toThrow();
    expect(body).not.toBe(forgedBody);
  });

  it('rejects an expired token', () => {
    const expired = jwt.sign({ ...payload, exp: Math.floor(Date.now() / 1000) - 10 }, 'test-jwt-secret');

    expect(() => verifyToken(expired)).toThrow(jwt.TokenExpiredError);
  });
});
