import { Router } from 'express';
import { AuthController } from '../controllers/auth.controller';
import { authenticateUser } from '../middlewares/auth.middleware';
import {
  accessRequestLimiter,
  forgotPasswordLimiter,
  loginLimiter,
  resetCodeLimiters,
} from '../middlewares/rateLimit.middleware';

const router = Router();

// Public routes (the ones that check passwords or codes, or send emails, are rate limited)
router.post('/register', accessRequestLimiter, AuthController.register);
router.post('/login', loginLimiter, AuthController.login);
router.post('/logout', AuthController.logout);
router.post('/forgot-password', forgotPasswordLimiter, AuthController.forgotPassword);
router.post('/verify-otp', ...resetCodeLimiters, AuthController.verifyOTP);
router.post('/reset-password', ...resetCodeLimiters, AuthController.resetPassword);
router.post('/refresh-token', AuthController.refreshToken);

// Protected routes (requires valid JWT token)
router.get('/me', authenticateUser as any, AuthController.getMe);
router.put('/profile', authenticateUser as any, AuthController.updateProfile);
router.put('/change-password', authenticateUser as any, AuthController.changePassword);
router.post('/first-login-reset', authenticateUser as any, AuthController.firstLoginReset);
router.get('/test', authenticateUser as any, (req: any, res: any) => {
  res.status(200).json({
    success: true,
    message: 'Authentication test route successful',
    data: {
      user: req.user
    }
  });
});

export default router;
