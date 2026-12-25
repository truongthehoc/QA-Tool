import { z } from 'zod';

export const createLogBodySchema = z.object({
  software_id: z.coerce.number().int().positive().nullable().optional(),
  software_name: z.string().trim().max(150).nullable().optional(),
  action_type: z.enum(['install', 'printer_fix', 'audio_fix', 'update']).default('install'),
  action_name: z.string().trim().max(100).nullable().optional(),
  client_version: z.string().trim().min(1).max(32),
  hostname: z.string().trim().min(1).max(128),
  os_version: z.string().trim().max(128).nullable().optional(),
  ipv4: z.string().trim().max(45).nullable().optional(),
  status: z.enum(['success', 'reboot_required', 'failed', 'timeout']),
  exit_code: z.coerce.number().int().nullable().optional(),
  duration_ms: z.coerce.number().int().min(0).nullable().optional(),
  error_message: z.string().max(4096).nullable().optional(),
});

export const adminLogsQuerySchema = z.object({
  status: z.enum(['success', 'reboot_required', 'failed', 'timeout']).optional(),
  action_type: z.enum(['install', 'printer_fix', 'audio_fix', 'update']).optional(),
  hostname: z.string().trim().max(128).optional(),
  software_id: z.coerce.number().int().positive().optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});
