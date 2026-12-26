import type { Request, Response } from 'express';
import { rateLimit, type Options } from 'express-rate-limit';

/**
 * Limits on public auth routes, to stop password guessing, reset-code guessing and email flooding.
 *
 * Counts are kept in memory, so they reset when the server restarts and are not shared between
 * several server instances. That is enough for a single backend; use a shared store (e.g. Redis)
 * if the backend is ever scaled out.
 *
 * Behind a reverse proxy (nginx in docker-compose), set TRUST_PROXY so the limits use the
 * visitor's address instead of the proxy's. See src/app.ts.
 */

const FIFTEEN_MINUTES = 15 * 60 * 1000;
const ONE_HOUR = 60 * 60 * 1000;

const TOO_MANY_ATTEMPTS = 'Too many attempts. Please wait a few minutes and try again.';

const tooManyRequests: Options['handler'] = (_req: Request, res: Response, _next, options) => {
  res.status(options.statusCode).json({ success: false, message: TOO_MANY_ATTEMPTS });
};

const baseOptions: Partial<Options> = {
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: tooManyRequests,
};

const emailFromBody = (req: Request): string => String(req.body?.email ?? '').trim().toLowerCase();

/** Login: 10 failed attempts per 15 minutes from one address. Successful logins are not counted. */
export const loginLimiter = rateLimit({
  ...baseOptions,
  windowMs: FIFTEEN_MINUTES,
  limit: 10,
  skipSuccessfulRequests: true,
});

/** Asking for a reset code: 5 requests per 15 minutes from one address, so inboxes cannot be flooded. */
export const forgotPasswordLimiter = rateLimit({
  ...baseOptions,
  windowMs: FIFTEEN_MINUTES,
  limit: 5,
});

/** Access requests (sign-up): 5 per hour from one address, so the admin's list cannot be flooded. */
export const accessRequestLimiter = rateLimit({
  ...baseOptions,
  windowMs: ONE_HOUR,
  limit: 5,
});

/**
 * Checking or using a reset code (verify-otp and reset-password share these counts).
 * Only wrong codes are counted:
 * - 10 per 15 minutes from one address
 * - 5 per 15 minutes for one email, from any address, so a 6-digit code cannot be guessed
 *   by spreading attempts over many addresses
 */
const resetCodeIpLimiter = rateLimit({
  ...baseOptions,
  windowMs: FIFTEEN_MINUTES,
  limit: 10,
  skipSuccessfulRequests: true,
});

const resetCodeEmailLimiter = rateLimit({
  ...baseOptions,
  windowMs: FIFTEEN_MINUTES,
  limit: 5,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => `email:${emailFromBody(req)}`,
  skip: (req) => !emailFromBody(req),
});

export const resetCodeLimiters = [resetCodeIpLimiter, resetCodeEmailLimiter];
