import { NextFunction, Request, Response } from 'express';
import { env } from '../config/env';
import { User } from '../models/User';
import { verifyAuthToken } from '../services/auth.service';
import { AppError } from '../utils/AppError';

export async function requireAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const token = req.cookies?.[env.COOKIE_NAME];
    if (!token || typeof token !== 'string') {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication required.');
    }

    const payload = verifyAuthToken(token);
    const user = await User.findById(payload.sub).select('_id name email');
    if (!user) {
      throw new AppError(401, 'UNAUTHORIZED', 'Session is no longer valid.');
    }

    req.user = {
      id: user._id.toString(),
      name: user.name,
      email: user.email,
    };
    next();
  } catch (err) {
    next(err);
  }
}
