import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole } from '../../middlewares/auth';
import { validate } from '../../middlewares/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import { AppError } from '../../utils/errors';

export const publicUploadsRouter = Router();
export const adminUploadsRouter = Router();

const MAX_ICON_BYTES = 3 * 1024 * 1024; // 3 MB
const UPLOAD_ROOT = path.resolve(process.env.UPLOAD_DIR || path.join(process.cwd(), 'uploads'));
const ICONS_DIR = path.join(UPLOAD_ROOT, 'icons');

const ALLOWED_EXT_MIME: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
};

const SAFE_FILENAME_RE = /^[a-f0-9-]{36}\.(png|jpg|webp|gif|ico)$/;

const uploadIconSchema = z.object({
  filename: z.string().trim().min(1).max(200).optional(),
  data_url: z.string().min(1, 'Thiếu dữ liệu ảnh').max(5_000_000, 'File ảnh quá lớn (tối đa 3 MB)'),
});

function detectImageExtension(buffer: Buffer): string | null {
  if (buffer.length < 12) return null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return '.png';
  }
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return '.jpg';
  }
  // GIF: GIF87a / GIF89a
  if (buffer.subarray(0, 4).toString('ascii') === 'GIF8') {
    return '.gif';
  }
  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return '.webp';
  }
  // ICO: 00 00 01 00
  if (buffer[0] === 0x00 && buffer[1] === 0x00 && buffer[2] === 0x01 && buffer[3] === 0x00) {
    return '.ico';
  }
  return null;
}

// Public: GET /api/v1/uploads/icons/:filename
publicUploadsRouter.get(
  '/icons/:filename',
  asyncHandler(async (req, res) => {
    const filename = String(req.params.filename || '').toLowerCase();
    if (!SAFE_FILENAME_RE.test(filename)) {
      throw new AppError(404, 'FILE_NOT_FOUND', 'Không tìm thấy ảnh logo.');
    }

    const filePath = path.join(ICONS_DIR, filename);
    try {
      await fs.access(filePath);
    } catch {
      throw new AppError(404, 'FILE_NOT_FOUND', 'Không tìm thấy ảnh logo.');
    }

    const ext = path.extname(filename);
    res.setHeader('Content-Type', ALLOWED_EXT_MIME[ext] || 'application/octet-stream');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.sendFile(filePath);
  })
);

// Protected Admin: POST /api/v1/admin/uploads/icon
adminUploadsRouter.use(requireAuth, requireRole('admin'));

adminUploadsRouter.post(
  '/icon',
  validate(uploadIconSchema, 'body'),
  asyncHandler(async (req, res) => {
    const { data_url } = req.body as { data_url: string };

    const match = /^data:image\/[a-zA-Z0-9.+-]+;base64,([A-Za-z0-9+/=\s]+)$/.exec(data_url);
    if (!match) {
      throw new AppError(
        400,
        'INVALID_IMAGE_FORMAT',
        'Định dạng ảnh không hợp lệ. Chỉ chấp nhận PNG, JPG, WebP, GIF hoặc ICO.'
      );
    }

    const buffer = Buffer.from(match[1], 'base64');
    if (buffer.length === 0 || buffer.length > MAX_ICON_BYTES) {
      throw new AppError(400, 'IMAGE_TOO_LARGE', 'Kích thước ảnh logo tối đa 1 MB.');
    }

    const ext = detectImageExtension(buffer);
    if (!ext) {
      throw new AppError(
        400,
        'UNSUPPORTED_IMAGE_TYPE',
        'File không phải ảnh hợp lệ. Chỉ hỗ trợ PNG, JPG, WebP, GIF hoặc ICO (không hỗ trợ SVG).'
      );
    }

    await fs.mkdir(ICONS_DIR, { recursive: true });
    const filename = `${crypto.randomUUID()}${ext}`;
    const filePath = path.join(ICONS_DIR, filename);
    await fs.writeFile(filePath, buffer);

    const forwardedProto = String(req.headers['x-forwarded-proto'] || '')
      .split(',')[0]
      .trim();
    const protocol = forwardedProto || req.protocol || 'http';
    const host = req.get('host');
    const url = `${protocol}://${host}/api/v1/uploads/icons/${filename}`;

    res.status(201).json({
      data: {
        filename,
        url,
        size_bytes: buffer.length,
        content_type: ALLOWED_EXT_MIME[ext],
      },
    });
  })
);
