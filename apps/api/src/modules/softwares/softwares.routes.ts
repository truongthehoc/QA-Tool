import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../db/prisma';
import { requireAuth, requireRole } from '../../middlewares/auth';
import { validate } from '../../middlewares/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import { AppError } from '../../utils/errors';
import { toSoftwareAdminDTO, toSoftwarePublicDTO } from '../../utils/mappers';
import { resolveDownloadRedirectUrl } from '../assets/githubAssets';
import {
  adminSoftwaresQuerySchema,
  createSoftwareBodySchema,
  idParamSchema,
  publicSoftwaresQuerySchema,
  updateSoftwareBodySchema,
} from './softwares.schema';

export const publicSoftwaresRouter = Router();
export const adminSoftwaresRouter = Router();

const SOFTWARE_CATEGORIES_KEY = 'software_categories';
const DEFAULT_SOFTWARE_CATEGORIES = [
  'browser',
  'office',
  'utility',
  'driver',
  'security',
  'other',
];

const updateCategoriesSchema = z.object({
  categories: z
    .array(z.string().trim().min(1, 'Tên danh mục không được để trống').max(64))
    .min(1, 'Cần có ít nhất 1 danh mục')
    .max(50, 'Tối đa 50 danh mục'),
  renames: z
    .array(
      z.object({
        from: z.string().trim().min(1).max(64),
        to: z.string().trim().min(1).max(64),
      })
    )
    .optional()
    .default([]),
});

function dedupeCategories(list: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of list) {
    const val = raw.trim();
    if (!val) continue;
    const key = val.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(val);
  }
  return out;
}

async function loadSoftwareCategories(includeFromSoftwares = true): Promise<string[]> {
  let configured = DEFAULT_SOFTWARE_CATEGORIES;
  try {
    const row = await prisma.siteSetting.findUnique({ where: { key: SOFTWARE_CATEGORIES_KEY } });
    if (row) {
      const parsed = JSON.parse(row.valueJson) as unknown;
      if (Array.isArray(parsed)) {
        const cleaned = dedupeCategories(
          parsed.filter((x): x is string => typeof x === 'string')
        );
        if (cleaned.length > 0) configured = cleaned;
      }
    }
  } catch {
    configured = DEFAULT_SOFTWARE_CATEGORIES;
  }

  if (!includeFromSoftwares) return configured;

  try {
    const existingRows = await prisma.software.findMany({
      distinct: ['category'],
      select: { category: true },
      orderBy: { category: 'asc' },
    });
    return dedupeCategories([...configured, ...existingRows.map((r) => r.category)]);
  } catch {
    return configured;
  }
}

// Public: GET /api/v1/softwares/categories
publicSoftwaresRouter.get(
  '/categories',
  asyncHandler(async (_req, res) => {
    const categories = await loadSoftwareCategories(true);
    res.json({ data: categories });
  })
);

// Public: GET /api/v1/softwares
publicSoftwaresRouter.get(
  '/',
  validate(publicSoftwaresQuerySchema, 'query'),
  asyncHandler(async (req, res) => {
    const { category, q, auto_install } = req.query as {
      category?: string;
      q?: string;
      auto_install?: string;
    };

    const isAutoInstallQuery =
      auto_install !== undefined && (auto_install === 'true' || auto_install === '1');

    const where: Prisma.SoftwareWhereInput = {
      ...(isAutoInstallQuery ? { isAutoInstall: true } : { isEnabled: true }),
      ...(auto_install !== undefined && !isAutoInstallQuery ? { isAutoInstall: false } : {}),
      ...(category ? { category } : {}),
      ...(q
        ? {
            OR: [{ name: { contains: q } }, { slug: { contains: q } }, { description: { contains: q } }],
          }
        : {}),
    };

    const items = await prisma.software.findMany({
      where,
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });

    res.json({ data: items.map(toSoftwarePublicDTO) });
  })
);

// Public: GET /api/v1/softwares/:id/download
// Supports private GitHub Releases via server-side PAT redirect (PAT never exposed to client)
publicSoftwaresRouter.get(
  '/:id/download',
  validate(idParamSchema, 'params'),
  asyncHandler(async (req, res) => {
    const { id } = req.params as unknown as { id: number };
    const software = await prisma.software.findFirst({
      where: {
        id: BigInt(id),
        OR: [{ isEnabled: true }, { isAutoInstall: true }],
      },
    });

    if (!software) {
      throw new AppError(404, 'SOFTWARE_NOT_FOUND', 'Không tìm thấy phần mềm hoặc đã bị tắt.');
    }

    const redirectUrl = await resolveDownloadRedirectUrl(
      software.downloadUrl,
      software.isPrivateRepo
    );

    res.setHeader('Cache-Control', 'no-store');
    res.redirect(302, redirectUrl);
  })
);

// Protected Admin routes
adminSoftwaresRouter.use(requireAuth, requireRole('admin', 'operator'));

// GET /api/v1/admin/softwares/categories
adminSoftwaresRouter.get(
  '/categories',
  asyncHandler(async (_req, res) => {
    const categories = await loadSoftwareCategories(true);
    res.json({ data: categories, defaults: DEFAULT_SOFTWARE_CATEGORIES });
  })
);

// PUT /api/v1/admin/softwares/categories
adminSoftwaresRouter.put(
  '/categories',
  requireRole('admin'),
  validate(updateCategoriesSchema, 'body'),
  asyncHandler(async (req, res) => {
    const body = req.body as {
      categories: string[];
      renames: Array<{ from: string; to: string }>;
    };

    const categories = dedupeCategories(body.categories);
    if (categories.length === 0) {
      throw new AppError(400, 'EMPTY_CATEGORIES', 'Cần có ít nhất 1 danh mục hợp lệ.');
    }

    const valueJson = JSON.stringify(categories);
    const validRenames = (body.renames ?? []).filter(
      (r) => r.from.trim() && r.to.trim() && r.from.trim() !== r.to.trim()
    );

    await prisma.$transaction(async (tx) => {
      for (const r of validRenames) {
        await tx.software.updateMany({
          where: { category: r.from.trim() },
          data: { category: r.to.trim() },
        });
      }

      await tx.siteSetting.upsert({
        where: { key: SOFTWARE_CATEGORIES_KEY },
        update: { valueJson },
        create: { key: SOFTWARE_CATEGORIES_KEY, valueJson },
      });
    });

    res.json({ data: categories, renamed_count: validRenames.length });
  })
);

adminSoftwaresRouter.get(
  '/',
  validate(adminSoftwaresQuerySchema, 'query'),
  asyncHandler(async (req, res) => {
    const { category, q, is_enabled, is_auto_install, page, limit } = req.query as unknown as {
      category?: string;
      q?: string;
      is_enabled?: string;
      is_auto_install?: string;
      page: number;
      limit: number;
    };

    const where: Prisma.SoftwareWhereInput = {
      ...(category ? { category } : {}),
      ...(is_enabled !== undefined
        ? { isEnabled: is_enabled === 'true' || is_enabled === '1' }
        : {}),
      ...(is_auto_install !== undefined
        ? { isAutoInstall: is_auto_install === 'true' || is_auto_install === '1' }
        : {}),
      ...(q
        ? {
            OR: [{ name: { contains: q } }, { slug: { contains: q } }, { description: { contains: q } }],
          }
        : {}),
    };

    const [total, items] = await prisma.$transaction([
      prisma.software.count({ where }),
      prisma.software.findMany({
        where,
        orderBy: [{ sortOrder: 'asc' }, { updatedAt: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    res.json({
      data: items.map(toSoftwareAdminDTO),
      meta: {
        page,
        limit,
        total,
        total_pages: Math.ceil(total / limit),
      },
    });
  })
);

adminSoftwaresRouter.get(
  '/:id',
  validate(idParamSchema, 'params'),
  asyncHandler(async (req, res) => {
    const { id } = req.params as unknown as { id: number };
    const software = await prisma.software.findUnique({ where: { id: BigInt(id) } });
    if (!software) {
      throw new AppError(404, 'SOFTWARE_NOT_FOUND', 'Không tìm thấy phần mềm.');
    }
    res.json({ data: toSoftwareAdminDTO(software) });
  })
);

adminSoftwaresRouter.post(
  '/',
  requireRole('admin'),
  validate(createSoftwareBodySchema, 'body'),
  asyncHandler(async (req, res) => {
    const body = req.body as {
      slug: string;
      name: string;
      category: string;
      description?: string | null;
      version: string;
      installer_type: 'exe' | 'msi' | 'zip' | 'clickonce' | 'bat';
      download_url: string;
      is_private_repo: boolean;
      silent_args: string;
      sha256?: string | null;
      file_size_mb?: number | null;
      timeout_seconds: number;
      icon_url?: string | null;
      is_auto_install: boolean;
      detect_service_name?: string | null;
      detect_registry_key?: string | null;
      detect_exe_path?: string | null;
      sort_order: number;
      is_enabled: boolean;
    };

    const created = await prisma.software.create({
      data: {
        slug: body.slug,
        name: body.name,
        category: body.category,
        description: body.description ?? null,
        version: body.version,
        installerType: body.installer_type,
        downloadUrl: body.download_url,
        isPrivateRepo: body.is_private_repo,
        silentArgs: body.silent_args,
        sha256: body.sha256 ?? null,
        fileSizeMb: body.file_size_mb ?? null,
        timeoutSeconds: body.timeout_seconds,
        iconUrl: body.icon_url ?? null,
        isAutoInstall: body.is_auto_install,
        detectServiceName: body.detect_service_name ?? null,
        detectRegistryKey: body.detect_registry_key ?? null,
        detectExePath: body.detect_exe_path ?? null,
        sortOrder: body.sort_order,
        isEnabled: body.is_enabled,
        createdById: BigInt(req.user!.id),
      },
    });

    res.status(201).json({ data: toSoftwareAdminDTO(created) });
  })
);

adminSoftwaresRouter.patch(
  '/:id',
  requireRole('admin'),
  validate(idParamSchema, 'params'),
  validate(updateSoftwareBodySchema, 'body'),
  asyncHandler(async (req, res) => {
    const { id } = req.params as unknown as { id: number };
    const body = req.body as Partial<{
      slug: string;
      name: string;
      category: string;
      description: string | null;
      version: string;
      installer_type: 'exe' | 'msi' | 'zip' | 'clickonce' | 'bat';
      download_url: string;
      is_private_repo: boolean;
      silent_args: string;
      sha256: string | null;
      file_size_mb: number | null;
      timeout_seconds: number;
      icon_url: string | null;
      is_auto_install: boolean;
      detect_service_name: string | null;
      detect_registry_key: string | null;
      detect_exe_path: string | null;
      sort_order: number;
      is_enabled: boolean;
    }>;

    const updated = await prisma.software.update({
      where: { id: BigInt(id) },
      data: {
        ...(body.slug !== undefined ? { slug: body.slug } : {}),
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.category !== undefined ? { category: body.category } : {}),
        ...(body.description !== undefined ? { description: body.description } : {}),
        ...(body.version !== undefined ? { version: body.version } : {}),
        ...(body.installer_type !== undefined ? { installerType: body.installer_type } : {}),
        ...(body.download_url !== undefined ? { downloadUrl: body.download_url } : {}),
        ...(body.is_private_repo !== undefined ? { isPrivateRepo: body.is_private_repo } : {}),
        ...(body.silent_args !== undefined ? { silentArgs: body.silent_args } : {}),
        ...(body.sha256 !== undefined ? { sha256: body.sha256 } : {}),
        ...(body.file_size_mb !== undefined ? { fileSizeMb: body.file_size_mb } : {}),
        ...(body.timeout_seconds !== undefined ? { timeoutSeconds: body.timeout_seconds } : {}),
        ...(body.icon_url !== undefined ? { iconUrl: body.icon_url } : {}),
        ...(body.is_auto_install !== undefined ? { isAutoInstall: body.is_auto_install } : {}),
        ...(body.detect_service_name !== undefined
          ? { detectServiceName: body.detect_service_name }
          : {}),
        ...(body.detect_registry_key !== undefined
          ? { detectRegistryKey: body.detect_registry_key }
          : {}),
        ...(body.detect_exe_path !== undefined ? { detectExePath: body.detect_exe_path } : {}),
        ...(body.sort_order !== undefined ? { sortOrder: body.sort_order } : {}),
        ...(body.is_enabled !== undefined ? { isEnabled: body.is_enabled } : {}),
      },
    });

    res.json({ data: toSoftwareAdminDTO(updated) });
  })
);

adminSoftwaresRouter.delete(
  '/:id',
  requireRole('admin'),
  validate(idParamSchema, 'params'),
  asyncHandler(async (req, res) => {
    const { id } = req.params as unknown as { id: number };
    await prisma.software.delete({ where: { id: BigInt(id) } });
    res.status(204).send();
  })
);
