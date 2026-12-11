import { Request, Response } from 'express';
import { ApiSuccessResponse, UserDto } from '@documind/shared';
import { env } from '../config/env';
import { getUserById, loginUser, registerUser } from '../services/auth.service';
import { LoginInput, RegisterInput } from '../validators/auth.validator';

function setAuthCookie(res: Response, token: string): void {
  res.cookie(env.COOKIE_NAME, token, {
    httpOnly: env.COOKIE_OPTIONS.httpOnly,
    sameSite: env.COOKIE_OPTIONS.sameSite,
    secure: env.COOKIE_OPTIONS.secure,
    path: env.COOKIE_OPTIONS.path,
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

export async function registerController(
  req: Request,
  res: Response<ApiSuccessResponse<{ user: UserDto }>>
): Promise<void> {
  const input = req.body as RegisterInput;
  const { user, token } = await registerUser(input);
  setAuthCookie(res, token);
  res.status(201).json({ success: true, data: { user } });
}

export async function loginController(
  req: Request,
  res: Response<ApiSuccessResponse<{ user: UserDto }>>
): Promise<void> {
  const input = req.body as LoginInput;
  const { user, token } = await loginUser(input);
  setAuthCookie(res, token);
  res.status(200).json({ success: true, data: { user } });
}

export async function logoutController(
  _req: Request,
  res: Response<ApiSuccessResponse<{ message: string }>>
): Promise<void> {
  res.clearCookie(env.COOKIE_NAME, {
    httpOnly: env.COOKIE_OPTIONS.httpOnly,
    sameSite: env.COOKIE_OPTIONS.sameSite,
    secure: env.COOKIE_OPTIONS.secure,
    path: env.COOKIE_OPTIONS.path,
  });
  res.status(200).json({ success: true, data: { message: 'Logged out successfully.' } });
}

export async function meController(
  req: Request,
  res: Response<ApiSuccessResponse<{ user: UserDto }>>
): Promise<void> {
  const user = await getUserById(req.user!.id);
  res.status(200).json({ success: true, data: { user } });
}
