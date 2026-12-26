import { afterEach, describe, expect, it } from 'vitest';
import jwt from 'jsonwebtoken';
import {
  generateAccessToken,
  generateRefreshToken,
  verifyRefreshToken,
  verifyToken,
} from '../../../src/utils/jwt';
import { config } from '../../../src/config/env';

const payload = { userId: 7, email: 'pm@example.com', role: 'PROJECT_MANAGER' };

const lifetimeInSeconds = (token: string): number => {
  const { iat, exp } = jwt.decode(token) as { iat: number; exp: number };
  return exp - iat;
};

describe('JWT utilities', () => {
  const refreshSecret = config.JWT_REFRESH_SECRET;

  afterEach(() => {
    config.JWT_REFRESH_SECRET = refreshSecret;
  });

  it('creates an access token that verifies and keeps the payload', () => {
    const decoded = verifyToken(generateAccessToken(payload));

    expect(decoded).toMatchObject(payload);
  });

  it('gives access tokens 15 minutes and refresh tokens 7 days', () => {
    expect(lifetimeInSeconds(generateAccessToken(payload))).toBe(15 * 60);
    expect(lifetimeInSeconds(generateRefreshToken(payload))).toBe(7 * 24 * 60 * 60);
  });

  it('signs refresh tokens with a different secret than access tokens', () => {
    const refreshToken = generateRefreshToken(payload);

    expect(verifyRefreshToken(refreshToken)).toMatchObject(payload);
    expect(() => verifyToken(refreshToken)).toThrow();
  });

  it('keeps refresh and access tokens apart even when both use the same secret', () => {
    // Happens when JWT_REFRESH_SECRET is not set: the server then signs both with JWT_SECRET
    config.JWT_REFRESH_SECRET = config.JWT_SECRET;
    const refreshToken = generateRefreshToken(payload);
    const accessToken = generateAccessToken(payload);

    expect(() => verifyToken(refreshToken)).toThrow(jwt.JsonWebTokenError);
    expect(() => verifyRefreshToken(accessToken)).toThrow(jwt.JsonWebTokenError);
    expect(verifyToken(accessToken)).toMatchObject({ ...payload, type: 'access' });
    expect(verifyRefreshToken(refreshToken)).toMatchObject({ ...payload, type: 'refresh' });
  });

  it('rejects a correctly signed token that has no type', () => {
    const untyped = jwt.sign(payload, config.JWT_SECRET, { expiresIn: '15m' });

    expect(() => verifyToken(untyped)).toThrow(jwt.JsonWebTokenError);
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
