import { z } from 'zod';

export const loginBodySchema = z.object({
  username: z.string().trim().min(1, 'Tên đăng nhập không được trống').max(64),
  password: z.string().min(1, 'Mật khẩu không được trống').max(200),
});
