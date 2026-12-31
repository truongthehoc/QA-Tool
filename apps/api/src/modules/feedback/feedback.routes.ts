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

interface FeedbackRow {
  id: bigint | number;
  category: FeedbackCategory;
  title: string;
  message: string;
  contact: string | null;
  client_version: string | null;
  hostname: string | null;
  os_version: string | null;
  status: FeedbackStatus;
  admin_note: string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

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

let ensureTablePromise: Promise<void> | null = null;

/**
 * Ensures the `feedbacks` table exists on MySQL even if the host environment
 * deployed the API without manually running `prisma db push`.
 */
async function ensureFeedbackTable(): Promise<void> {
  if (!ensureTablePromise) {
    ensureTablePromise = prisma
      .$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS feedbacks (
          id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
          category ENUM('feature', 'bug', 'improvement', 'other') NOT NULL DEFAULT 'feature',
          title VARCHAR(160) NOT NULL,
          message TEXT NOT NULL,
          contact VARCHAR(191) NULL,
          client_version VARCHAR(32) NULL,
          hostname VARCHAR(128) NULL,
          os_version VARCHAR(128) NULL,
          status ENUM('new', 'reviewing', 'done', 'dismissed') NOT NULL DEFAULT 'new',
          admin_note TEXT NULL,
          created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
          updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
          PRIMARY KEY (id),
          INDEX idx_feedbacks_status_created (status, created_at),
          INDEX idx_feedbacks_category_created (category, created_at),
          INDEX idx_feedbacks_created_at (created_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
      `)
      .then(() => undefined)
      .catch((err) => {
        ensureTablePromise = null;
        throw err;
      });
  }
  await ensureTablePromise;
}

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function toFeedbackDTO(row: FeedbackRow): FeedbackDTO {
  return {
    id: Number(row.id),
    category: row.category,
    title: row.title,
    message: row.message,
    contact: row.contact ?? null,
    client_version: row.client_version ?? null,
    hostname: row.hostname ?? null,
    os_version: row.os_version ?? null,
    status: row.status,
    admin_note: row.admin_note ?? null,
    created_at: toIso(row.created_at),
    updated_at: toIso(row.updated_at),
  };
}

// Public: POST /api/v1/feedback
publicFeedbackRouter.post(
  '/',
  feedbackLimiter,
  validate(createFeedbackSchema, 'body'),
  asyncHandler(async (req, res) => {
    await ensureFeedbackTable();

    const body = req.body as z.infer<typeof createFeedbackSchema>;
    const contact = body.contact?.trim() || null;
    const clientVersion = body.client_version?.trim() || null;
    const hostname = body.hostname?.trim() || null;
    const osVersion = body.os_version?.trim() || null;

    await prisma.$executeRaw`
      INSERT INTO feedbacks (category, title, message, contact, client_version, hostname, os_version, status)
      VALUES (${body.category}, ${body.title}, ${body.message}, ${contact}, ${clientVersion}, ${hostname}, ${osVersion}, 'new')
    `;

    const [inserted] = await prisma.$queryRaw<{ id: bigint | number }[]>`
      SELECT LAST_INSERT_ID() AS id
    `;

    res.status(201).json({
      ok: true,
      id: inserted ? Number(inserted.id) : null,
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
    await ensureFeedbackTable();

    const { status, category, q, page, limit } = req.query as unknown as {
      status?: FeedbackStatus;
      category?: FeedbackCategory;
      q?: string;
      page: number;
      limit: number;
    };

    const clauses: string[] = [];
    const params: unknown[] = [];

    if (status) {
      clauses.push('status = ?');
      params.push(status);
    }
    if (category) {
      clauses.push('category = ?');
      params.push(category);
    }
    if (q) {
      const pattern = `%${q}%`;
      clauses.push('(title LIKE ? OR message LIKE ? OR contact LIKE ? OR hostname LIKE ?)');
      params.push(pattern, pattern, pattern, pattern);
    }

    const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const offset = (page - 1) * limit;

    const countRows = await prisma.$queryRawUnsafe<{ total: bigint | number }[]>(
      `SELECT COUNT(*) AS total FROM feedbacks ${whereSql}`,
      ...params
    );
    const total = Number(countRows[0]?.total ?? 0);

    const rows = await prisma.$queryRawUnsafe<FeedbackRow[]>(
      `
        SELECT id, category, title, message, contact, client_version, hostname, os_version, status, admin_note, created_at, updated_at
        FROM feedbacks
        ${whereSql}
        ORDER BY created_at DESC, id DESC
        LIMIT ? OFFSET ?
      `,
      ...params,
      limit,
      offset
    );

    const statusCountsRows = await prisma.$queryRaw<{ status: FeedbackStatus; cnt: bigint | number }[]>`
      SELECT status, COUNT(*) AS cnt FROM feedbacks GROUP BY status
    `;

    const counts: FeedbackCounts = {
      total: 0,
      new: 0,
      reviewing: 0,
      done: 0,
      dismissed: 0,
    };
    for (const r of statusCountsRows) {
      const n = Number(r.cnt);
      counts.total += n;
      if (r.status in counts) {
        counts[r.status] = n;
      }
    }

    res.json({
      data: rows.map(toFeedbackDTO),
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
    await ensureFeedbackTable();

    const idNum = Number(req.params.id);
    if (!Number.isInteger(idNum) || idNum <= 0) {
      throw new AppError(400, 'INVALID_ID', 'ID góp ý không hợp lệ.');
    }

    const body = req.body as z.infer<typeof updateFeedbackSchema>;
    const existing = await prisma.$queryRaw<FeedbackRow[]>`
      SELECT id, category, title, message, contact, client_version, hostname, os_version, status, admin_note, created_at, updated_at
      FROM feedbacks
      WHERE id = ${BigInt(idNum)}
      LIMIT 1
    `;

    if (existing.length === 0) {
      throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy góp ý này.');
    }

    const nextStatus = body.status ?? existing[0].status;
    const nextNote =
      body.admin_note !== undefined ? (body.admin_note?.trim() || null) : existing[0].admin_note;

    await prisma.$executeRaw`
      UPDATE feedbacks
      SET status = ${nextStatus}, admin_note = ${nextNote}
      WHERE id = ${BigInt(idNum)}
    `;

    const updated = await prisma.$queryRaw<FeedbackRow[]>`
      SELECT id, category, title, message, contact, client_version, hostname, os_version, status, admin_note, created_at, updated_at
      FROM feedbacks
      WHERE id = ${BigInt(idNum)}
      LIMIT 1
    `;

    res.json({ data: toFeedbackDTO(updated[0]) });
  })
);

// DELETE /api/v1/admin/feedback/:id
adminFeedbackRouter.delete(
  '/:id',
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    await ensureFeedbackTable();

    const idNum = Number(req.params.id);
    if (!Number.isInteger(idNum) || idNum <= 0) {
      throw new AppError(400, 'INVALID_ID', 'ID góp ý không hợp lệ.');
    }

    const affected = await prisma.$executeRaw`
      DELETE FROM feedbacks WHERE id = ${BigInt(idNum)}
    `;

    if (affected === 0) {
      throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy góp ý này.');
    }

    res.status(204).send();
  })
);
