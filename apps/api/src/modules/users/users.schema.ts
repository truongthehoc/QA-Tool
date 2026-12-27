import { z } from 'zod';

export const userIdParamSchema = z.object({
  id: z.coerce.number().int().positive('ID người dùng không hợp lệ'),
});

export const adminUsersQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  role: z.enum(['admin', 'operator']).optional(),
  is_active: z.enum(['true', 'false', '1', '0']).optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const createUserBodySchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, 'Tên đăng nhập phải có ít nhất 3 ký tự')
    .max(64, 'Tên đăng nhập tối đa 64 ký tự')
    .regex(
      /^[a-zA-Z0-9._-]+$/,
      'Tên đăng nhập chỉ gồm chữ cái, số, dấu chấm, gạch dưới và gạch ngang'
    ),
  email: z
    .string()
    .trim()
    .email('Email không hợp lệ')
    .max(191)
    .nullable()
    .optional(),
  password: z
    .string()
    .min(6, 'Mật khẩu phải có ít nhất 6 ký tự')
    .max(128, 'Mật khẩu tối đa 128 ký tự'),
  role: z.enum(['admin', 'operator']).default('operator'),
  is_active: z.boolean().default(true),
});

export const updateUserBodySchema = z
  .object({
    username: z
      .string()
      .trim()
      .min(3, 'Tên đăng nhập phải có ít nhất 3 ký tự')
      .max(64, 'Tên đăng nhập tối đa 64 ký tự')
      .regex(
        /^[a-zA-Z0-9._-]+$/,
        'Tên đăng nhập chỉ gồm chữ cái, số, dấu chấm, gạch dưới và gạch ngang'
      )
      .optional(),
    email: z
      .string()
      .trim()
      .email('Email không hợp lệ')
      .max(191)
      .nullable()
      .optional(),
    password: z
      .string()
      .min(6, 'Mật khẩu phải có ít nhất 6 ký tự')
      .max(128, 'Mật khẩu tối đa 128 ký tự')
      .optional(),
    role: z.enum(['admin', 'operator']).optional(),
    is_active: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, 'Cần ít nhất 1 trường để cập nhật');
