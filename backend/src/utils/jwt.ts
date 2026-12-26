import jwt, { type JwtPayload } from 'jsonwebtoken';
import { config } from '../config/env';

/**
 * Every token carries a "type" claim, and each verify function only accepts its own type.
 * This keeps a 7-day refresh token from being used as a 15-minute access token (and the other
 * way round), even when JWT_REFRESH_SECRET is not set and both are signed with JWT_SECRET.
 */
type TokenType = 'access' | 'refresh';

const sign = (payload: object, secret: string, type: TokenType, expiresIn: jwt.SignOptions['expiresIn']) =>
  jwt.sign({ ...payload, type }, secret, { expiresIn });

const verify = (token: string, secret: string, type: TokenType): JwtPayload => {
  const decoded = jwt.verify(token, secret);
  if (typeof decoded !== 'object' || decoded.type !== type) {
    throw new jwt.JsonWebTokenError(`Expected a ${type} token`);
  }
  return decoded;
};

/**
 * Generates a short-lived access token (15 minutes), sent with every API request
 */
export const generateAccessToken = (payload: object): string =>
  sign(payload, config.JWT_SECRET, 'access', '15m');

/**
 * Generates a long-lived refresh token (7 days), only used to get new access tokens
 */
export const generateRefreshToken = (payload: object): string =>
  sign(payload, config.JWT_REFRESH_SECRET, 'refresh', '7d');

/**
 * Verifies an access token and returns the decoded payload. Throws for refresh tokens.
 */
export const verifyToken = (token: string): any => verify(token, config.JWT_SECRET, 'access');

/**
 * Verifies a refresh token and returns the decoded payload. Throws for access tokens.
 */
export const verifyRefreshToken = (token: string): any => verify(token, config.JWT_REFRESH_SECRET, 'refresh');
