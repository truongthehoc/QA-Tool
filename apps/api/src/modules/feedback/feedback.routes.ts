import { Router } from 'express';
import { z } from 'zod';
import type { FeedbackCategory, FeedbackCounts, FeedbackDTO, FeedbackStatus } from '@it-tool/shared';
import { prisma } from '../../db/prisma';
import { requireAuth, requireRole } from '../../middlewares/auth';
import { feedbackLimiter } from '../../middlewares/rateLimit';
import { validate } from '../../middlewares/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import { AppError } from '../../utils/errors';

export const publicFeedbackRouter = Router();
export const adminFeedbackRouter = Router();

const FEEDBACK_STORAGE_KEY = 'user_feedbacks';

const VALID_CATEGORIES = ['feature', 'bug', 'improvement', 'other'] as const;
const VALID_STATUSES = ['new', 'reviewing', 'done', 'dismissed'] as const;

const createFeedbackSchema = z.object({
  category: z.enum(VALID_CATEGORIES).default('feature'),
  title: z.string().trim().min(3, 'Tiêu đề tối thiểu 3 ký tự').max(160, 'Tiêu đề tối đa 160 ký tự'),
  message: z.string().trim().min(5, 'Nội dung góp ý tối thiểu 5 ký tự').max(4000, 'Nội dung tối đa 4000 ký tự'),
  contact: z.string().trim().max(191).nullable().optional(),
  client_version: z.string().trim().max(32).nullable().optional(),
  hostname: z.string().trim().max(128).nullable().optional(),
  os_version: z.string().trim().max(128).nullable().optional(),
});

const listFeedbackQuerySchema = z.object({
  status: z.enum(VALID_STATUSES).optional(),
  category: z.enum(VALID_CATEGORIES).optional(),
  q: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

const updateFeedbackSchema = z
  .object({
    status: z.enum(VALID_STATUSES).optional(),
    admin_note: z.string().trim().max(2000).nullable().optional(),
  })
  .refine((v) => v.status !== undefined || v.admin_note !== undefined, {
    message: 'Cần cung cấp trạng thái hoặc ghi chú để cập nhật',
  });

/**
 * Stores user feedback inside the existing `site_settings` table (`LongText`)
 * so it works immediately on every MySQL/MariaDB deployment without requiring
 * CREATE TABLE DDL privileges or manual `prisma db push`.
 */
async function readAllFeedbacks(): Promise<FeedbackDTO[]> {
  const row = await prisma.siteSetting.findUnique({
    where: { key: FEEDBACK_STORAGE_KEY },
    select: { valueJson: true },
  });
  if (!row?.valueJson) return [];
  try {
    const parsed = JSON.parse(row.valueJson) as unknown;
    return Array.isArray(parsed) ? (parsed as FeedbackDTO[]) : [];
  } catch {
    return [];
  }
}

async function writeAllFeedbacks(items: FeedbackDTO[]): Promise<void> {
  const valueJson = JSON.stringify(items);
  await prisma.siteSetting.upsert({
    where: { key: FEEDBACK_STORAGE_KEY },
    update: { valueJson },
    create: { key: FEEDBACK_STORAGE_KEY, valueJson },
  });
}

// Public: POST /api/v1/feedback
publicFeedbackRouter.post(
  '/',
  feedbackLimiter,
  validate(createFeedbackSchema, 'body'),
  asyncHandler(async (req, res) => {
    const body = req.body as z.infer<typeof createFeedbackSchema>;
    const now = new Date().toISOString();

    const items = await readAllFeedbacks();
    const nextId = items.reduce((max, item) => (item.id > max ? item.id : max), 0) + 1;

    const entry: FeedbackDTO = {
      id: nextId,
      category: body.category,
      title: body.title,
      message: body.message,
      contact: body.contact?.trim() || null,
      client_version: body.client_version?.trim() || null,
      hostname: body.hostname?.trim() || null,
      os_version: body.os_version?.trim() || null,
      status: 'new',
      admin_note: null,
      created_at: now,
      updated_at: now,
    };

    items.unshift(entry);
    await writeAllFeedbacks(items);

    res.status(201).json({
      ok: true,
      id: entry.id,
    });
  })
);

// Protected Admin routes
adminFeedbackRouter.use(requireAuth, requireRole('admin', 'operator'));

// GET /api/v1/admin/feedback
adminFeedbackRouter.get(
  '/',
  validate(listFeedbackQuerySchema, 'query'),
  asyncHandler(async (req, res) => {
    const { status, category, q, page, limit } = req.query as unknown as {
      status?: FeedbackStatus;
      category?: FeedbackCategory;
      q?: string;
      page: number;
      limit: number;
    };

    const all = await readAllFeedbacks();

    const counts: FeedbackCounts = {
      total: all.length,
      new: 0,
      reviewing: 0,
      done: 0,
      dismissed: 0,
    };
    for (const item of all) {
      if (item.status in counts) {
        counts[item.status] += 1;
      }
    }

    const needle = q?.toLowerCase() ?? '';
    const filtered = all.filter((item) => {
      if (status && item.status !== status) return false;
      if (category && item.category !== category) return false;
      if (needle) {
        const hay = [item.title, item.message, item.contact ?? '', item.hostname ?? '']
          .join(' ')
          .toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });

    filtered.sort((a, b) => {
      const tDiff = new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      return tDiff !== 0 ? tDiff : b.id - a.id;
    });

    const total = filtered.length;
    const start = (page - 1) * limit;
    const pageItems = filtered.slice(start, start + limit);

    res.json({
      data: pageItems,
      counts,
      meta: {
        page,
        limit,
        total,
        total_pages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  })
);

// PATCH /api/v1/admin/feedback/:id
adminFeedbackRouter.patch(
  '/:id',
  validate(updateFeedbackSchema, 'body'),
  asyncHandler(async (req, res) => {
    const idNum = Number(req.params.id);
    if (!Number.isInteger(idNum) || idNum <= 0) {
      throw new AppError(400, 'INVALID_ID', 'ID góp ý không hợp lệ.');
    }

    const body = req.body as z.infer<typeof updateFeedbackSchema>;
    const items = await readAllFeedbacks();
    const idx = items.findIndex((item) => item.id === idNum);

    if (idx === -1) {
      throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy góp ý này.');
    }

    const updated: FeedbackDTO = {
      ...items[idx],
      status: body.status ?? items[idx].status,
      admin_note:
        body.admin_note !== undefined ? (body.admin_note?.trim() || null) : items[idx].admin_note,
      updated_at: new Date().toISOString(),
    };

    items[idx] = updated;
    await writeAllFeedbacks(items);

    res.json({ data: updated });
  })
);

// DELETE /api/v1/admin/feedback/:id
adminFeedbackRouter.delete(
  '/:id',
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const idNum = Number(req.params.id);
    if (!Number.isInteger(idNum) || idNum <= 0) {
      throw new AppError(400, 'INVALID_ID', 'ID góp ý không hợp lệ.');
    }

    const items = await readAllFeedbacks();
    const next = items.filter((item) => item.id !== idNum);

    if (next.length === items.length) {
      throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy góp ý này.');
    }

    await writeAllFeedbacks(next);
    res.status(204).send();
  })
);
