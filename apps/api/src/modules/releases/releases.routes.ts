import { Router } from 'express';
import { Prisma } from '@prisma/client';
import semver from 'semver';
import { prisma } from '../../db/prisma';
import { requireAuth, requireRole } from '../../middlewares/auth';
import { validate } from '../../middlewares/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import { AppError } from '../../utils/errors';
import {
  formatPublicChangelog,
  normalizeGithubReleaseAssetUrl,
  toAppReleaseAdminDTO,
  toAppReleasePublicDTO,
} from '../../utils/mappers';
import {
  adminReleasesQuerySchema,
  createReleaseBodySchema,
  latestReleaseQuerySchema,
  releaseIdParamSchema,
  updaterParamsSchema,
  updateReleaseBodySchema,
} from './releases.schema';

export const publicReleasesRouter = Router();
export const updaterRouter = Router();
export const adminReleasesRouter = Router();

async function getLatestPublishedRelease(platform: string) {
  const releases = await prisma.appRelease.findMany({
    where: { platform, isPublished: true },
    orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
    take: 50,
  });

  if (releases.length === 0) return null;

  return [...releases].sort((a, b) => {
    const validA = semver.valid(a.version);
    const validB = semver.valid(b.version);
    if (validA && validB) return semver.rcompare(validA, validB);
    return b.publishedAt.getTime() - a.publishedAt.getTime();
  })[0];
}

// Public: GET /api/v1/releases?platform=windows-x86_64&limit=10
publicReleasesRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const platform =
      typeof req.query.platform === 'string' && req.query.platform.trim()
        ? req.query.platform.trim()
        : 'windows-x86_64';
    const rawLimit = Number(req.query.limit);
    const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.trunc(rawLimit), 1), 30) : 10;

    const releases = await prisma.appRelease.findMany({
      where: { platform, isPublished: true },
      orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
      take: 50,
    });

    const sorted = [...releases]
      .sort((a, b) => {
        const validA = semver.valid(a.version);
        const validB = semver.valid(b.version);
        if (validA && validB) return semver.rcompare(validA, validB);
        return b.publishedAt.getTime() - a.publishedAt.getTime();
      })
      .slice(0, limit);

    res.json({ data: sorted.map(toAppReleasePublicDTO) });
  })
);

// Public: GET /api/v1/releases/latest?current=0.1.0&platform=windows-x86_64
publicReleasesRouter.get(
  '/latest',
  validate(latestReleaseQuerySchema, 'query'),
  asyncHandler(async (req, res) => {
    const { current, platform } = req.query as { current?: string; platform: string };
    const latest = await getLatestPublishedRelease(platform);

    if (!latest) {
      res.json({
        has_update: false,
        force_update: false,
        current_version: current ?? null,
        latest: null,
      });
      return;
    }

    const validCurrent = current ? semver.valid(current) : null;
    const validLatest = semver.valid(latest.version);
    const hasUpdate =
      validCurrent && validLatest
        ? semver.gt(validLatest, validCurrent)
        : current
          ? current !== latest.version
          : true;

    res.json({
      has_update: hasUpdate,
      force_update: hasUpdate ? latest.forceUpdate : false,
      current_version: current ?? null,
      latest: toAppReleasePublicDTO(latest),
    });
  })
);

// Public: GET /api/v1/updater/:target/:arch/:current_version (tauri-plugin-updater format)
updaterRouter.get(
  '/:target/:arch/:current_version',
  validate(updaterParamsSchema, 'params'),
  asyncHandler(async (req, res) => {
    const { target, arch, current_version } = req.params as {
      target: string;
      arch: string;
      current_version: string;
    };

    const platform = `${target}-${arch}`;
    const latest = await getLatestPublishedRelease(platform);

    if (!latest || !latest.signature) {
      res.status(204).send();
      return;
    }

    const validCurrent = semver.valid(current_version);
    const validLatest = semver.valid(latest.version);

    if (!validCurrent || !validLatest || !semver.gt(validLatest, validCurrent)) {
      res.status(204).send();
      return;
    }

    res.json({
      version: latest.version,
      notes: formatPublicChangelog(latest.changelog),
      pub_date: latest.publishedAt.toISOString(),
      url: normalizeGithubReleaseAssetUrl(latest.downloadUrl),
      signature: latest.signature,
    });
  })
);

// Protected Admin routes
adminReleasesRouter.use(requireAuth, requireRole('admin', 'operator'));

adminReleasesRouter.get(
  '/',
  validate(adminReleasesQuerySchema, 'query'),
  asyncHandler(async (req, res) => {
    const { platform, is_published, page, limit } = req.query as unknown as {
      platform?: string;
      is_published?: string;
      page: number;
      limit: number;
    };

    const where: Prisma.AppReleaseWhereInput = {
      ...(platform ? { platform } : {}),
      ...(is_published !== undefined
        ? { isPublished: is_published === 'true' || is_published === '1' }
        : {}),
    };

    const [total, items] = await prisma.$transaction([
      prisma.appRelease.count({ where }),
      prisma.appRelease.findMany({
        where,
        orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    res.json({
      data: items.map(toAppReleaseAdminDTO),
      meta: {
        page,
        limit,
        total,
        total_pages: Math.ceil(total / limit),
      },
    });
  })
);

adminReleasesRouter.post(
  '/',
  requireRole('admin'),
  validate(createReleaseBodySchema, 'body'),
  asyncHandler(async (req, res) => {
    const body = req.body as {
      version: string;
      platform: string;
      changelog?: string | null;
      download_url: string;
      signature?: string | null;
      sha256?: string | null;
      force_update: boolean;
      is_published: boolean;
      published_at?: string;
    };

    const created = await prisma.appRelease.create({
      data: {
        version: body.version,
        platform: body.platform,
        changelog: body.changelog ?? null,
        downloadUrl: body.download_url,
        signature: body.signature ?? null,
        sha256: body.sha256 ?? null,
        forceUpdate: body.force_update,
        isPublished: body.is_published,
        publishedAt: body.published_at ? new Date(body.published_at) : new Date(),
        createdById: BigInt(req.user!.id),
      },
    });

    res.status(201).json({ data: toAppReleaseAdminDTO(created) });
  })
);

adminReleasesRouter.patch(
  '/:id',
  requireRole('admin'),
  validate(releaseIdParamSchema, 'params'),
  validate(updateReleaseBodySchema, 'body'),
  asyncHandler(async (req, res) => {
    const { id } = req.params as unknown as { id: number };
    const body = req.body as Partial<{
      version: string;
      platform: string;
      changelog: string | null;
      download_url: string;
      signature: string | null;
      sha256: string | null;
      force_update: boolean;
      is_published: boolean;
      published_at: string;
    }>;

    const updated = await prisma.appRelease.update({
      where: { id: BigInt(id) },
      data: {
        ...(body.version !== undefined ? { version: body.version } : {}),
        ...(body.platform !== undefined ? { platform: body.platform } : {}),
        ...(body.changelog !== undefined ? { changelog: body.changelog } : {}),
        ...(body.download_url !== undefined ? { downloadUrl: body.download_url } : {}),
        ...(body.signature !== undefined ? { signature: body.signature } : {}),
        ...(body.sha256 !== undefined ? { sha256: body.sha256 } : {}),
        ...(body.force_update !== undefined ? { forceUpdate: body.force_update } : {}),
        ...(body.is_published !== undefined ? { isPublished: body.is_published } : {}),
        ...(body.published_at !== undefined ? { publishedAt: new Date(body.published_at) } : {}),
      },
    });

    res.json({ data: toAppReleaseAdminDTO(updated) });
  })
);

adminReleasesRouter.delete(
  '/:id',
  requireRole('admin'),
  validate(releaseIdParamSchema, 'params'),
  asyncHandler(async (req, res) => {
    const { id } = req.params as unknown as { id: number };
    await prisma.appRelease.delete({ where: { id: BigInt(id) } });
    res.status(204).send();
  })
);
