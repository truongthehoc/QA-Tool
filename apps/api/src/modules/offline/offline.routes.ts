import { Router } from 'express';
import { z } from 'zod';
import type { OfflineManifestDTO } from '@it-tool/shared';
import { prisma } from '../../db/prisma';
import { validate } from '../../middlewares/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import { toSoftwarePublicDTO } from '../../utils/mappers';

export const offlineRouter = Router();

const manifestQuerySchema = z.object({
  bundles: z.string().trim().max(500).optional(),
});

// Public: GET /api/v1/offline-manifest?bundles=goi-van-phong,goi-ke-toan
offlineRouter.get(
  '/',
  validate(manifestQuerySchema, 'query'),
  asyncHandler(async (req, res) => {
    const { bundles: bundlesParam } = req.query as { bundles?: string };
    const filterSlugs = bundlesParam
      ? bundlesParam
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : null;

    const bundles = await prisma.softwareBundle.findMany({
      where: {
        isEnabled: true,
        ...(filterSlugs && filterSlugs.length > 0 ? { slug: { in: filterSlugs } } : {}),
      },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      include: {
        items: {
          orderBy: { sortOrder: 'asc' },
          include: { software: true },
        },
      },
    });

    const autoInstallSoftwares = await prisma.software.findMany({
      where: { isEnabled: true, isAutoInstall: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });

    const softwares =
      filterSlugs && filterSlugs.length > 0
        ? Array.from(
            new Map(
              [
                ...autoInstallSoftwares,
                ...bundles.flatMap((bundle) =>
                  bundle.items
                    .filter((item) => item.software.isEnabled)
                    .map((item) => item.software)
                ),
              ].map((sw) => [Number(sw.id), sw])
            ).values()
          )
        : await prisma.software.findMany({
            where: { isEnabled: true },
            orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
          });

    const manifest: OfflineManifestDTO = {
      schema_version: 1,
      generated_at: new Date().toISOString(),
      api_base_url: `${req.protocol}://${req.get('host')}/api/v1`,
      softwares: softwares.map((sw) => {
        const dto = toSoftwarePublicDTO(sw);
        return {
          ...dto,
          local_filename: `${dto.slug}.${dto.installer_type}`,
        };
      }),
      bundles: bundles.map((bundle) => ({
        id: Number(bundle.id),
        slug: bundle.slug,
        name: bundle.name,
        description: bundle.description,
        icon_url: bundle.iconUrl,
        sort_order: bundle.sortOrder,
        software_ids: bundle.items
          .filter((item) => item.software.isEnabled)
          .map((item) => Number(item.software.id)),
      })),
    };

    res.setHeader('Content-Disposition', 'attachment; filename="manifest.json"');
    res.json(manifest);
  })
);
