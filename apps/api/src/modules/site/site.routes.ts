import { Router } from 'express';
import { z } from 'zod';
import type { LandingScreenshotItem, SiteAnalyticsSummaryDTO } from '@it-tool/shared';
import { prisma } from '../../db/prisma';
import { requireAuth, requireRole } from '../../middlewares/auth';
import { validate } from '../../middlewares/validate';
import { asyncHandler } from '../../utils/asyncHandler';

export const publicSiteRouter = Router();
export const adminSiteRouter = Router();

const SCREENSHOTS_KEY = 'landing_screenshots';

export const DEFAULT_LANDING_SCREENSHOTS: LandingScreenshotItem[] = [
  {
    id: 'simple',
    label: 'Chế độ Đơn giản',
    src: '/screenshots/simple-mode.jpg',
    caption: 'Giao diện 1-Click trực quan cho người dùng phổ thông với nhãn An toàn rõ ràng.',
  },
  {
    id: 'software',
    label: 'Cài phần mềm hàng loạt',
    src: '/screenshots/software-installer.jpg',
    caption: 'Tích chọn nhiều phần mềm hoặc gói cài sẵn (Bundles), tự tải & cài ngầm không popup.',
  },
  {
    id: 'dark',
    label: 'Tiện ích & Dark Mode',
    src: '/screenshots/utilities-dark.jpg',
    caption: 'Xem mật khẩu Wi-Fi, kiểm tra dung lượng ổ đĩa, tối ưu Pin/Nguồn với giao diện tối dịu mắt.',
  },
];

const screenshotSrcSchema = z
  .string()
  .trim()
  .min(1, 'Thiếu đường dẫn ảnh')
  .max(1024)
  .refine(
    (val) =>
      val.startsWith('https://') ||
      val.startsWith('/') ||
      val.startsWith('http://localhost:') ||
      val.startsWith('http://127.0.0.1:'),
    'Chỉ chấp nhận URL HTTPS, đường dẫn /screenshots/... hoặc localhost khi dev'
  );

const updateScreenshotsSchema = z.object({
  items: z
    .array(
      z.object({
        id: z.string().trim().min(1).max(64),
        label: z.string().trim().min(1, 'Cần nhập tiêu đề ngắn').max(80),
        src: screenshotSrcSchema,
        caption: z.string().trim().max(300).default(''),
      })
    )
    .max(10, 'Tối đa 10 hình ảnh minh họa'),
});

const trackEventSchema = z.object({
  event_type: z.enum(['page_view', 'download_click']),
  path: z.string().trim().max(255).optional().default('/'),
  version: z.string().trim().max(32).nullable().optional(),
});

const analyticsQuerySchema = z.object({
  days: z.coerce.number().int().min(7).max(90).default(14),
});

async function loadScreenshots(): Promise<LandingScreenshotItem[]> {
  try {
    const row = await prisma.siteSetting.findUnique({ where: { key: SCREENSHOTS_KEY } });
    if (!row) return DEFAULT_LANDING_SCREENSHOTS;
    const parsed = JSON.parse(row.valueJson) as unknown;
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed as LandingScreenshotItem[];
    }
    return DEFAULT_LANDING_SCREENSHOTS;
  } catch {
    return DEFAULT_LANDING_SCREENSHOTS;
  }
}

function toDayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

// Public: GET /api/v1/site/screenshots
publicSiteRouter.get(
  '/screenshots',
  asyncHandler(async (_req, res) => {
    const items = await loadScreenshots();
    res.json({ data: items });
  })
);

// Public: POST /api/v1/site/events
publicSiteRouter.post(
  '/events',
  validate(trackEventSchema, 'body'),
  asyncHandler(async (req, res) => {
    const body = req.body as {
      event_type: 'page_view' | 'download_click';
      path: string;
      version?: string | null;
    };

    const ua = String(req.headers['user-agent'] || '').slice(0, 255) || null;
    const ref = String(req.headers['referer'] || '').slice(0, 255) || null;

    await prisma.siteEvent.create({
      data: {
        eventType: body.event_type,
        path: body.path || '/',
        version: body.version ?? null,
        userAgent: ua,
        referrer: ref,
      },
    });

    res.status(201).json({ ok: true });
  })
);

// Protected Admin routes
adminSiteRouter.use(requireAuth, requireRole('admin', 'operator'));

// GET /api/v1/admin/site/screenshots
adminSiteRouter.get(
  '/screenshots',
  asyncHandler(async (_req, res) => {
    const items = await loadScreenshots();
    res.json({ data: items, defaults: DEFAULT_LANDING_SCREENSHOTS });
  })
);

// PUT /api/v1/admin/site/screenshots
adminSiteRouter.put(
  '/screenshots',
  requireRole('admin'),
  validate(updateScreenshotsSchema, 'body'),
  asyncHandler(async (req, res) => {
    const { items } = req.body as { items: LandingScreenshotItem[] };
    const valueJson = JSON.stringify(items);

    await prisma.siteSetting.upsert({
      where: { key: SCREENSHOTS_KEY },
      update: { valueJson },
      create: { key: SCREENSHOTS_KEY, valueJson },
    });

    res.json({ data: items });
  })
);

// GET /api/v1/admin/site/analytics?days=14
adminSiteRouter.get(
  '/analytics',
  validate(analyticsQuerySchema, 'query'),
  asyncHandler(async (req, res) => {
    const { days } = req.query as unknown as { days: number };

    const now = new Date();
    const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const start7d = new Date(startToday);
    start7d.setDate(start7d.getDate() - 6);
    const start30d = new Date(startToday);
    start30d.setDate(start30d.getDate() - 29);
    const startChart = new Date(startToday);
    startChart.setDate(startChart.getDate() - (days - 1));

    const [
      totalVisits,
      totalDownloads,
      visitsToday,
      downloadsToday,
      visits7d,
      downloads7d,
      visits30d,
      downloads30d,
      recentEvents,
    ] = await Promise.all([
      prisma.siteEvent.count({ where: { eventType: 'page_view' } }),
      prisma.siteEvent.count({ where: { eventType: 'download_click' } }),
      prisma.siteEvent.count({
        where: { eventType: 'page_view', createdAt: { gte: startToday } },
      }),
      prisma.siteEvent.count({
        where: { eventType: 'download_click', createdAt: { gte: startToday } },
      }),
      prisma.siteEvent.count({
        where: { eventType: 'page_view', createdAt: { gte: start7d } },
      }),
      prisma.siteEvent.count({
        where: { eventType: 'download_click', createdAt: { gte: start7d } },
      }),
      prisma.siteEvent.count({
        where: { eventType: 'page_view', createdAt: { gte: start30d } },
      }),
      prisma.siteEvent.count({
        where: { eventType: 'download_click', createdAt: { gte: start30d } },
      }),
      prisma.siteEvent.findMany({
        where: { createdAt: { gte: startChart } },
        select: { eventType: true, createdAt: true },
        orderBy: { createdAt: 'asc' },
      }),
    ]);

    const bucketMap = new Map<string, { visits: number; downloads: number }>();
    for (let i = 0; i < days; i += 1) {
      const d = new Date(startChart);
      d.setDate(startChart.getDate() + i);
      bucketMap.set(toDayKey(d), { visits: 0, downloads: 0 });
    }

    for (const ev of recentEvents) {
      const key = toDayKey(ev.createdAt);
      const bucket = bucketMap.get(key);
      if (!bucket) continue;
      if (ev.eventType === 'page_view') bucket.visits += 1;
      else bucket.downloads += 1;
    }

    const daily = Array.from(bucketMap.entries()).map(([date, vals]) => ({
      date,
      visits: vals.visits,
      downloads: vals.downloads,
    }));

    const conversionRate =
      totalVisits > 0 ? Math.min(100, Math.round((totalDownloads / totalVisits) * 1000) / 10) : 0;

    const payload: SiteAnalyticsSummaryDTO = {
      total_visits: totalVisits,
      total_downloads: totalDownloads,
      visits_today: visitsToday,
      downloads_today: downloadsToday,
      visits_7d: visits7d,
      downloads_7d: downloads7d,
      visits_30d: visits30d,
      downloads_30d: downloads30d,
      conversion_rate: conversionRate,
      daily,
    };

    res.json({ data: payload });
  })
);
