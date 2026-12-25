import { z } from 'zod';

const httpsUrlSchema = z
  .string()
  .trim()
  .url('URL không hợp lệ')
  .max(1024)
  .refine((val) => val.startsWith('https://'), 'Chỉ chấp nhận URL HTTPS');

export const bundleIdParamSchema = z.object({
  id: z.coerce.number().int().positive('ID không hợp lệ'),
});

export const adminBundlesQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  is_enabled: z.enum(['true', 'false', '1', '0']).optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const createBundleBodySchema = z.object({
  slug: z
    .string()
    .trim()
    .min(2)
    .max(100)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'slug chỉ gồm chữ thường, số và dấu gạch ngang'),
  name: z.string().trim().min(1).max(150),
  description: z.string().trim().max(500).nullable().optional(),
  icon_url: httpsUrlSchema.nullable().optional(),
  sort_order: z.coerce.number().int().min(-1000).max(10000).default(0),
  is_enabled: z.boolean().default(true),
  software_ids: z.array(z.coerce.number().int().positive()).max(100).default([]),
});

export const updateBundleBodySchema = createBundleBodySchema
  .partial()
  .refine((data) => Object.keys(data).length > 0, 'Cần ít nhất 1 trường để cập nhật');
