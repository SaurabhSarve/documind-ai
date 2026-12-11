import { Router } from 'express';
import {
  loginController,
  logoutController,
  meController,
  registerController,
} from '../controllers/auth.controller';
import { requireAuth } from '../middleware/auth';
import { authRateLimiter } from '../middleware/rateLimit';
import { validateBody } from '../middleware/validate';
import { asyncHandler } from '../utils/asyncHandler';
import { loginSchema, registerSchema } from '../validators/auth.validator';

const router = Router();

router.post(
  '/register',
  authRateLimiter,
  validateBody(registerSchema),
  asyncHandler(registerController)
);
router.post('/login', authRateLimiter, validateBody(loginSchema), asyncHandler(loginController));
router.post('/logout', asyncHandler(logoutController));
router.get('/me', requireAuth, asyncHandler(meController));

export default router;
