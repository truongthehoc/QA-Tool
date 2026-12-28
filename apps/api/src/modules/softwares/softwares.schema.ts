import { z } from 'zod';

const httpsUrlSchema = z
  .string()
  .trim()
  .url('URL không hợp lệ')
  .max(1024)
  .refine((val) => val.startsWith('https://'), 'Chỉ chấp nhận URL HTTPS');

const iconUrlSchema = z
  .string()
  .trim()
  .url('URL logo không hợp lệ')
  .max(1024)
  .refine(
    (val) =>
      val.startsWith('https://') ||
      val.startsWith('http://localhost:') ||
      val.startsWith('http://127.0.0.1:'),
    'Chỉ chấp nhận URL HTTPS (hoặc localhost khi chạy dev)'
  );

const sha256Schema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-f0-9]{64}$/, 'sha256 phải là chuỗi hex 64 ký tự');

export const idParamSchema = z.object({
  id: z.coerce.number().int().positive('ID không hợp lệ'),
});

export const publicSoftwaresQuerySchema = z.object({
  category: z.string().trim().max(64).optional(),
  q: z.string().trim().max(100).optional(),
  auto_install: z.enum(['true', 'false', '1', '0']).optional(),
});

export const adminSoftwaresQuerySchema = z.object({
  category: z.string().trim().max(64).optional(),
  q: z.string().trim().max(100).optional(),
  is_enabled: z.enum(['true', 'false', '1', '0']).optional(),
  is_auto_install: z.enum(['true', 'false', '1', '0']).optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const createSoftwareBodySchema = z.object({
  slug: z
    .string()
    .trim()
    .min(2)
    .max(100)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'slug chỉ gồm chữ thường, số và dấu gạch ngang'),
  name: z.string().trim().min(1).max(150),
  category: z.string().trim().min(1).max(64),
  description: z.string().trim().max(500).nullable().optional(),
  version: z.string().trim().min(1).max(64),
  installer_type: z.enum(['exe', 'msi', 'zip', 'clickonce', 'bat']).default('exe'),
  download_url: httpsUrlSchema,
  is_private_repo: z.boolean().default(false),
  silent_args: z.string().max(500).default(''),
  sha256: sha256Schema.nullable().optional(),
  file_size_mb: z.coerce.number().positive().max(50000).nullable().optional(),
  timeout_seconds: z.coerce.number().int().min(30).max(7200).default(600),
  icon_url: iconUrlSchema.nullable().optional(),
  is_auto_install: z.boolean().default(false),
  detect_service_name: z.string().trim().max(128).nullable().optional(),
  detect_registry_key: z.string().trim().max(255).nullable().optional(),
  detect_exe_path: z.string().trim().max(500).nullable().optional(),
  sort_order: z.coerce.number().int().min(-1000).max(10000).default(0),
  is_enabled: z.boolean().default(true),
});

export const updateSoftwareBodySchema = createSoftwareBodySchema
  .partial()
  .refine((data) => Object.keys(data).length > 0, 'Cần ít nhất 1 trường để cập nhật');
