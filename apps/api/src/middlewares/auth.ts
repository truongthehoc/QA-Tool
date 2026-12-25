import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import type { UserRole } from '@it-tool/shared';
import { env } from '../config/env';
import { AppError } from '../utils/errors';

interface JwtPayload {
  sub: string;
  username: string;
  role: UserRole;
}

export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next(new AppError(401, 'UNAUTHORIZED', 'Thiếu token xác thực'));
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    return next(new AppError(401, 'UNAUTHORIZED', 'Token không hợp lệ'));
  }

  try {
    const decoded = jwt.verify(token, env.JWT_SECRET) as JwtPayload;
    const userId = Number(decoded.sub);
    if (!Number.isInteger(userId) || userId <= 0) {
      return next(new AppError(401, 'UNAUTHORIZED', 'Token không hợp lệ'));
    }

    req.user = {
      id: userId,
      username: decoded.username,
      role: decoded.role,
    };
    return next();
  } catch {
    return next(new AppError(401, 'UNAUTHORIZED', 'Token đã hết hạn hoặc không hợp lệ'));
  }
}

export function requireRole(...roles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      return next(new AppError(401, 'UNAUTHORIZED', 'Chưa đăng nhập'));
    }
    if (!roles.includes(req.user.role)) {
      return next(new AppError(403, 'FORBIDDEN', 'Bạn không có quyền thực hiện thao tác này'));
    }
    return next();
  };
}
