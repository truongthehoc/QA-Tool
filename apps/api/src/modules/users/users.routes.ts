import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { Prisma } from '@prisma/client';
import { prisma } from '../../db/prisma';
import { requireAuth, requireRole } from '../../middlewares/auth';
import { validate } from '../../middlewares/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import { AppError } from '../../utils/errors';
import { toUserDTO } from '../../utils/mappers';
import {
  adminUsersQuerySchema,
  createUserBodySchema,
  updateUserBodySchema,
  userIdParamSchema,
} from './users.schema';

export const adminUsersRouter = Router();

// Chỉ tài khoản role=admin mới được quản lý người dùng
adminUsersRouter.use(requireAuth, requireRole('admin'));

// GET /api/v1/admin/users
adminUsersRouter.get(
  '/',
  validate(adminUsersQuerySchema, 'query'),
  asyncHandler(async (req, res) => {
    const { q, role, is_active, page, limit } = req.query as unknown as {
      q?: string;
      role?: 'admin' | 'operator';
      is_active?: string;
      page: number;
      limit: number;
    };

    const where: Prisma.UserWhereInput = {
      ...(role ? { role } : {}),
      ...(is_active !== undefined
        ? { isActive: is_active === 'true' || is_active === '1' }
        : {}),
      ...(q
        ? {
            OR: [{ username: { contains: q } }, { email: { contains: q } }],
          }
        : {}),
    };

    const [total, items] = await prisma.$transaction([
      prisma.user.count({ where }),
      prisma.user.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    res.json({
      data: items.map(toUserDTO),
      meta: {
        page,
        limit,
        total,
        total_pages: Math.ceil(total / limit),
      },
    });
  })
);

// GET /api/v1/admin/users/:id
adminUsersRouter.get(
  '/:id',
  validate(userIdParamSchema, 'params'),
  asyncHandler(async (req, res) => {
    const { id } = req.params as unknown as { id: number };
    const user = await prisma.user.findUnique({ where: { id: BigInt(id) } });
    if (!user) {
      throw new AppError(404, 'USER_NOT_FOUND', 'Không tìm thấy người dùng.');
    }
    res.json({ data: toUserDTO(user) });
  })
);

// POST /api/v1/admin/users
adminUsersRouter.post(
  '/',
  validate(createUserBodySchema, 'body'),
  asyncHandler(async (req, res) => {
    const body = req.body as {
      username: string;
      email?: string | null;
      password: string;
      role: 'admin' | 'operator';
      is_active: boolean;
    };

    const passwordHash = await bcrypt.hash(body.password, 10);

    try {
      const created = await prisma.user.create({
        data: {
          username: body.username,
          email: body.email ?? null,
          passwordHash,
          role: body.role,
          isActive: body.is_active,
        },
      });
      res.status(201).json({ data: toUserDTO(created) });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new AppError(
          409,
          'DUPLICATE_USER',
          'Tên đăng nhập hoặc email đã tồn tại trong hệ thống.'
        );
      }
      throw err;
    }
  })
);

// PATCH /api/v1/admin/users/:id
adminUsersRouter.patch(
  '/:id',
  validate(userIdParamSchema, 'params'),
  validate(updateUserBodySchema, 'body'),
  asyncHandler(async (req, res) => {
    const { id } = req.params as unknown as { id: number };
    const body = req.body as Partial<{
      username: string;
      email: string | null;
      password: string;
      role: 'admin' | 'operator';
      is_active: boolean;
    }>;

    const existing = await prisma.user.findUnique({ where: { id: BigInt(id) } });
    if (!existing) {
      throw new AppError(404, 'USER_NOT_FOUND', 'Không tìm thấy người dùng.');
    }

    const isSelf = req.user!.id === id;
    if (isSelf && body.is_active === false) {
      throw new AppError(400, 'CANNOT_DISABLE_SELF', 'Bạn không thể tự khóa tài khoản của chính mình.');
    }
    if (isSelf && body.role && body.role !== 'admin') {
      throw new AppError(400, 'CANNOT_DEMOTE_SELF', 'Bạn không thể tự hạ quyền của chính mình.');
    }

    // Đảm bảo luôn còn ít nhất 1 admin đang hoạt động
    if (
      existing.role === 'admin' &&
      existing.isActive &&
      ((body.role && body.role !== 'admin') || body.is_active === false)
    ) {
      const otherAdmins = await prisma.user.count({
        where: {
          role: 'admin',
          isActive: true,
          id: { not: BigInt(id) },
        },
      });
      if (otherAdmins === 0) {
        throw new AppError(
          400,
          'LAST_ADMIN_REQUIRED',
          'Hệ thống phải có ít nhất 1 tài khoản Admin đang hoạt động.'
        );
      }
    }

    const passwordHash = body.password ? await bcrypt.hash(body.password, 10) : undefined;

    try {
      const updated = await prisma.user.update({
        where: { id: BigInt(id) },
        data: {
          ...(body.username !== undefined ? { username: body.username } : {}),
          ...(body.email !== undefined ? { email: body.email } : {}),
          ...(passwordHash !== undefined ? { passwordHash } : {}),
          ...(body.role !== undefined ? { role: body.role } : {}),
          ...(body.is_active !== undefined ? { isActive: body.is_active } : {}),
        },
      });
      res.json({ data: toUserDTO(updated) });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new AppError(
          409,
          'DUPLICATE_USER',
          'Tên đăng nhập hoặc email đã tồn tại trong hệ thống.'
        );
      }
      throw err;
    }
  })
);

// DELETE /api/v1/admin/users/:id
adminUsersRouter.delete(
  '/:id',
  validate(userIdParamSchema, 'params'),
  asyncHandler(async (req, res) => {
    const { id } = req.params as unknown as { id: number };

    if (req.user!.id === id) {
      throw new AppError(400, 'CANNOT_DELETE_SELF', 'Bạn không thể tự xóa tài khoản đang đăng nhập.');
    }

    const existing = await prisma.user.findUnique({ where: { id: BigInt(id) } });
    if (!existing) {
      throw new AppError(404, 'USER_NOT_FOUND', 'Không tìm thấy người dùng.');
    }

    if (existing.role === 'admin' && existing.isActive) {
      const otherAdmins = await prisma.user.count({
        where: {
          role: 'admin',
          isActive: true,
          id: { not: BigInt(id) },
        },
      });
      if (otherAdmins === 0) {
        throw new AppError(
          400,
          'LAST_ADMIN_REQUIRED',
          'Không thể xóa tài khoản Admin cuối cùng của hệ thống.'
        );
      }
    }

    await prisma.user.delete({ where: { id: BigInt(id) } });
    res.status(204).send();
  })
);
