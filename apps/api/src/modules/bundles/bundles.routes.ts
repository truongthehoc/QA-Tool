import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { prisma } from '../../db/prisma';
import { requireAuth, requireRole } from '../../middlewares/auth';
import { validate } from '../../middlewares/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import { AppError } from '../../utils/errors';
import { toSoftwareBundleAdminDTO, toSoftwareBundlePublicDTO } from '../../utils/mappers';
import {
  adminBundlesQuerySchema,
  bundleIdParamSchema,
  createBundleBodySchema,
  updateBundleBodySchema,
} from './bundles.schema';

export const publicBundlesRouter = Router();
export const adminBundlesRouter = Router();

const bundleInclude = {
  items: {
    orderBy: { sortOrder: 'asc' as const },
    include: { software: true },
  },
};

function dedupeIds(ids: number[]): number[] {
  return Array.from(new Set(ids));
}

// Public: GET /api/v1/bundles
publicBundlesRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    const items = await prisma.softwareBundle.findMany({
      where: { isEnabled: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      include: bundleInclude,
    });

    res.json({ data: items.map(toSoftwareBundlePublicDTO) });
  })
);

// Protected Admin routes
adminBundlesRouter.use(requireAuth, requireRole('admin', 'operator'));

adminBundlesRouter.get(
  '/',
  validate(adminBundlesQuerySchema, 'query'),
  asyncHandler(async (req, res) => {
    const { q, is_enabled, page, limit } = req.query as unknown as {
      q?: string;
      is_enabled?: string;
      page: number;
      limit: number;
    };

    const where: Prisma.SoftwareBundleWhereInput = {
      ...(is_enabled !== undefined
        ? { isEnabled: is_enabled === 'true' || is_enabled === '1' }
        : {}),
      ...(q
        ? {
            OR: [{ name: { contains: q } }, { slug: { contains: q } }, { description: { contains: q } }],
          }
        : {}),
    };

    const [total, items] = await prisma.$transaction([
      prisma.softwareBundle.count({ where }),
      prisma.softwareBundle.findMany({
        where,
        orderBy: [{ sortOrder: 'asc' }, { updatedAt: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
        include: bundleInclude,
      }),
    ]);

    res.json({
      data: items.map(toSoftwareBundleAdminDTO),
      meta: {
        page,
        limit,
        total,
        total_pages: Math.ceil(total / limit),
      },
    });
  })
);

adminBundlesRouter.get(
  '/:id',
  validate(bundleIdParamSchema, 'params'),
  asyncHandler(async (req, res) => {
    const { id } = req.params as unknown as { id: number };
    const bundle = await prisma.softwareBundle.findUnique({
      where: { id: BigInt(id) },
      include: bundleInclude,
    });
    if (!bundle) {
      throw new AppError(404, 'BUNDLE_NOT_FOUND', 'Không tìm thấy gói cài đặt.');
    }
    res.json({ data: toSoftwareBundleAdminDTO(bundle) });
  })
);

adminBundlesRouter.post(
  '/',
  requireRole('admin'),
  validate(createBundleBodySchema, 'body'),
  asyncHandler(async (req, res) => {
    const body = req.body as {
      slug: string;
      name: string;
      description?: string | null;
      icon_url?: string | null;
      sort_order: number;
      is_enabled: boolean;
      software_ids: number[];
    };

    const uniqueSoftwareIds = dedupeIds(body.software_ids);
    if (uniqueSoftwareIds.length > 0) {
      const existingCount = await prisma.software.count({
        where: { id: { in: uniqueSoftwareIds.map((sid) => BigInt(sid)) } },
      });
      if (existingCount !== uniqueSoftwareIds.length) {
        throw new AppError(400, 'INVALID_SOFTWARE_IDS', 'Một hoặc nhiều phần mềm không tồn tại.');
      }
    }

    const created = await prisma.softwareBundle.create({
      data: {
        slug: body.slug,
        name: body.name,
        description: body.description ?? null,
        iconUrl: body.icon_url ?? null,
        sortOrder: body.sort_order,
        isEnabled: body.is_enabled,
        createdById: BigInt(req.user!.id),
        items: {
          create: uniqueSoftwareIds.map((softwareId, index) => ({
            softwareId: BigInt(softwareId),
            sortOrder: index,
          })),
        },
      },
      include: bundleInclude,
    });

    res.status(201).json({ data: toSoftwareBundleAdminDTO(created) });
  })
);

adminBundlesRouter.patch(
  '/:id',
  requireRole('admin'),
  validate(bundleIdParamSchema, 'params'),
  validate(updateBundleBodySchema, 'body'),
  asyncHandler(async (req, res) => {
    const { id } = req.params as unknown as { id: number };
    const body = req.body as Partial<{
      slug: string;
      name: string;
      description: string | null;
      icon_url: string | null;
      sort_order: number;
      is_enabled: boolean;
      software_ids: number[];
    }>;

    const uniqueSoftwareIds = body.software_ids ? dedupeIds(body.software_ids) : undefined;
    if (uniqueSoftwareIds && uniqueSoftwareIds.length > 0) {
      const existingCount = await prisma.software.count({
        where: { id: { in: uniqueSoftwareIds.map((sid) => BigInt(sid)) } },
      });
      if (existingCount !== uniqueSoftwareIds.length) {
        throw new AppError(400, 'INVALID_SOFTWARE_IDS', 'Một hoặc nhiều phần mềm không tồn tại.');
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      if (uniqueSoftwareIds !== undefined) {
        await tx.softwareBundleItem.deleteMany({
          where: { bundleId: BigInt(id) },
        });
      }

      return tx.softwareBundle.update({
        where: { id: BigInt(id) },
        data: {
          ...(body.slug !== undefined ? { slug: body.slug } : {}),
          ...(body.name !== undefined ? { name: body.name } : {}),
          ...(body.description !== undefined ? { description: body.description } : {}),
          ...(body.icon_url !== undefined ? { iconUrl: body.icon_url } : {}),
          ...(body.sort_order !== undefined ? { sortOrder: body.sort_order } : {}),
          ...(body.is_enabled !== undefined ? { isEnabled: body.is_enabled } : {}),
          ...(uniqueSoftwareIds !== undefined
            ? {
                items: {
                  create: uniqueSoftwareIds.map((softwareId, index) => ({
                    softwareId: BigInt(softwareId),
                    sortOrder: index,
                  })),
                },
              }
            : {}),
        },
        include: bundleInclude,
      });
    });

    res.json({ data: toSoftwareBundleAdminDTO(updated) });
  })
);

adminBundlesRouter.delete(
  '/:id',
  requireRole('admin'),
  validate(bundleIdParamSchema, 'params'),
  asyncHandler(async (req, res) => {
    const { id } = req.params as unknown as { id: number };
    await prisma.softwareBundle.delete({ where: { id: BigInt(id) } });
    res.status(204).send();
  })
);
