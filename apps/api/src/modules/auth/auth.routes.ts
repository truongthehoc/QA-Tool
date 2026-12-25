import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt, { type SignOptions } from 'jsonwebtoken';
import { prisma } from '../../db/prisma';
import { env } from '../../config/env';
import { requireAuth } from '../../middlewares/auth';
import { loginLimiter } from '../../middlewares/rateLimit';
import { validate } from '../../middlewares/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import { AppError } from '../../utils/errors';
import { toUserDTO } from '../../utils/mappers';
import { loginBodySchema } from './auth.schema';

export const authRouter = Router();

authRouter.post(
  '/login',
  loginLimiter,
  validate(loginBodySchema, 'body'),
  asyncHandler(async (req, res) => {
    const { username, password } = req.body as { username: string; password: string };

    const user = await prisma.user.findUnique({ where: { username } });
    if (!user || !user.isActive) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Sai tên đăng nhập hoặc mật khẩu.');
    }

    const isMatch = await bcrypt.compare(password, user.passwordHash);
    if (!isMatch) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Sai tên đăng nhập hoặc mật khẩu.');
    }

    await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    const signOptions: SignOptions = {
      expiresIn: env.JWT_EXPIRES_IN as SignOptions['expiresIn'],
    };

    const accessToken = jwt.sign(
      {
        sub: String(user.id),
        username: user.username,
        role: user.role,
      },
      env.JWT_SECRET,
      signOptions
    );

    const decoded = jwt.decode(accessToken) as { exp?: number; iat?: number } | null;
    const expiresIn =
      decoded?.exp && decoded?.iat ? Math.max(0, decoded.exp - decoded.iat) : 28800;

    res.json({
      access_token: accessToken,
      token_type: 'Bearer',
      expires_in: expiresIn,
      user: {
        id: Number(user.id),
        username: user.username,
        email: user.email,
        role: user.role,
      },
    });
  })
);

authRouter.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = await prisma.user.findUnique({
      where: { id: BigInt(req.user!.id) },
    });

    if (!user || !user.isActive) {
      throw new AppError(401, 'UNAUTHORIZED', 'Tài khoản không còn hoạt động.');
    }

    res.json({ data: toUserDTO(user) });
  })
);
