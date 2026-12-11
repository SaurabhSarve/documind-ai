import bcrypt from 'bcryptjs';
import jwt, { SignOptions } from 'jsonwebtoken';
import { UserDto } from '@documind/shared';
import { env } from '../config/env';
import { User } from '../models/User';
import { AppError } from '../utils/AppError';
import { LoginInput, RegisterInput } from '../validators/auth.validator';

export interface JwtPayload {
  sub: string;
  email: string;
}

export function signAuthToken(userId: string, email: string): string {
  const options: SignOptions = {
    expiresIn: env.JWT_EXPIRES_IN as SignOptions['expiresIn'],
  };
  return jwt.sign({ sub: userId, email }, env.JWT_SECRET, options);
}

export function verifyAuthToken(token: string): JwtPayload {
  try {
    const decoded = jwt.verify(token, env.JWT_SECRET) as jwt.JwtPayload;
    if (!decoded || typeof decoded.sub !== 'string' || typeof decoded.email !== 'string') {
      throw new AppError(401, 'UNAUTHORIZED', 'Invalid authentication token.');
    }
    return { sub: decoded.sub, email: decoded.email };
  } catch (err) {
    if (err instanceof AppError) {
      throw err;
    }
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication session expired or invalid.');
  }
}

export async function registerUser(
  input: RegisterInput
): Promise<{ user: UserDto; token: string }> {
  const existing = await User.findOne({ email: input.email });
  if (existing) {
    throw new AppError(409, 'CONFLICT', 'An account with this email already exists.');
  }

  const saltRounds = env.NODE_ENV === 'test' ? 6 : 12;
  const passwordHash = await bcrypt.hash(input.password, saltRounds);

  const user = await User.create({
    name: input.name,
    email: input.email,
    passwordHash,
  });

  const userDto = user.toDto();
  const token = signAuthToken(userDto.id, userDto.email);
  return { user: userDto, token };
}

export async function loginUser(input: LoginInput): Promise<{ user: UserDto; token: string }> {
  const user = await User.findOne({ email: input.email });
  if (!user) {
    throw new AppError(401, 'UNAUTHORIZED', 'Invalid email or password.');
  }

  const isValid = await bcrypt.compare(input.password, user.passwordHash);
  if (!isValid) {
    throw new AppError(401, 'UNAUTHORIZED', 'Invalid email or password.');
  }

  const userDto = user.toDto();
  const token = signAuthToken(userDto.id, userDto.email);
  return { user: userDto, token };
}

export async function getUserById(userId: string): Promise<UserDto> {
  const user = await User.findById(userId);
  if (!user) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authenticated user no longer exists.');
  }
  return user.toDto();
}
