import semver from 'semver';
import { z } from 'zod';

const httpsUrlSchema = z
  .string()
  .trim()
  .url('URL không hợp lệ')
  .max(1024)
  .refine((val) => val.startsWith('https://'), 'Chỉ chấp nhận URL HTTPS');

const semverSchema = z
  .string()
  .trim()
  .refine((val) => semver.valid(val) !== null, 'version phải đúng chuẩn SemVer (vd: 0.2.0)');

const sha256Schema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-f0-9]{64}$/, 'sha256 phải là chuỗi hex 64 ký tự');

export const releaseIdParamSchema = z.object({
  id: z.coerce.number().int().positive('ID không hợp lệ'),
});

export const latestReleaseQuerySchema = z.object({
  current: z.string().trim().max(32).optional(),
  platform: z.string().trim().max(32).default('windows-x86_64'),
});

export const updaterParamsSchema = z.object({
  target: z.string().trim().min(1).max(32),
  arch: z.string().trim().min(1).max(32),
  current_version: z.string().trim().min(1).max(32),
});

export const adminReleasesQuerySchema = z.object({
  platform: z.string().trim().max(32).optional(),
  is_published: z.enum(['true', 'false', '1', '0']).optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const createReleaseBodySchema = z.object({
  version: semverSchema,
  platform: z.string().trim().min(1).max(32).default('windows-x86_64'),
  changelog: z.string().max(10000).nullable().optional(),
  download_url: httpsUrlSchema,
  signature: z.string().max(4096).nullable().optional(),
  sha256: sha256Schema.nullable().optional(),
  force_update: z.boolean().default(false),
  is_published: z.boolean().default(true),
  published_at: z.string().datetime().optional(),
});

export const updateReleaseBodySchema = createReleaseBodySchema
  .partial()
  .refine((data) => Object.keys(data).length > 0, 'Cần ít nhất 1 trường để cập nhật');
