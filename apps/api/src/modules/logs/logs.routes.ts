import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { prisma } from '../../db/prisma';
import { requireAuth, requireRole } from '../../middlewares/auth';
import { logsLimiter } from '../../middlewares/rateLimit';
import { validate } from '../../middlewares/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import { toInstallLogDTO } from '../../utils/mappers';
import { adminLogsQuerySchema, createLogBodySchema } from './logs.schema';

export const publicLogsRouter = Router();
export const adminLogsRouter = Router();

// Public: POST /api/v1/logs
publicLogsRouter.post(
  '/',
  logsLimiter,
  validate(createLogBodySchema, 'body'),
  asyncHandler(async (req, res) => {
    const body = req.body as {
      software_id?: number | null;
      software_name?: string | null;
      action_type: 'install' | 'printer_fix' | 'audio_fix' | 'update';
      action_name?: string | null;
      client_version: string;
      hostname: string;
      os_version?: string | null;
      ipv4?: string | null;
      status: 'success' | 'reboot_required' | 'failed' | 'timeout';
      exit_code?: number | null;
      duration_ms?: number | null;
      error_message?: string | null;
    };

    let validSoftwareId: bigint | null = null;
    let resolvedSoftwareName = body.software_name ?? null;

    if (body.software_id) {
      const software = await prisma.software.findUnique({
        where: { id: BigInt(body.software_id) },
        select: { id: true, name: true },
      });
      if (software) {
        validSoftwareId = software.id;
        resolvedSoftwareName = resolvedSoftwareName ?? software.name;
      }
    }

    const created = await prisma.installLog.create({
      data: {
        softwareId: validSoftwareId,
        softwareName: resolvedSoftwareName,
        actionType: body.action_type,
        actionName: body.action_name ?? null,
        clientVersion: body.client_version,
        hostname: body.hostname,
        osVersion: body.os_version ?? null,
        ipv4: body.ipv4 ?? null,
        status: body.status,
        exitCode: body.exit_code ?? null,
        durationMs: body.duration_ms ?? null,
        errorMessage: body.error_message ?? null,
      },
      select: { id: true },
    });

    res.status(201).json({ id: Number(created.id) });
  })
);

// Protected: GET /api/v1/admin/logs
adminLogsRouter.use(requireAuth, requireRole('admin', 'operator'));

adminLogsRouter.get(
  '/',
  validate(adminLogsQuerySchema, 'query'),
  asyncHandler(async (req, res) => {
    const { status, action_type, hostname, software_id, from, to, page, limit } =
      req.query as unknown as {
        status?: 'success' | 'reboot_required' | 'failed' | 'timeout';
        action_type?: 'install' | 'printer_fix' | 'audio_fix' | 'update';
        hostname?: string;
        software_id?: number;
        from?: string;
        to?: string;
        page: number;
        limit: number;
      };

    const where: Prisma.InstallLogWhereInput = {
      ...(status ? { status } : {}),
      ...(action_type ? { actionType: action_type } : {}),
      ...(hostname ? { hostname: { contains: hostname } } : {}),
      ...(software_id ? { softwareId: BigInt(software_id) } : {}),
      ...(from || to
        ? {
            createdAt: {
              ...(from ? { gte: new Date(from) } : {}),
              ...(to ? { lte: new Date(to) } : {}),
            },
          }
        : {}),
    };

    const [total, items] = await prisma.$transaction([
      prisma.installLog.count({ where }),
      prisma.installLog.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    res.json({
      data: items.map(toInstallLogDTO),
      meta: {
        page,
        limit,
        total,
        total_pages: Math.ceil(total / limit),
      },
    });
  })
);
