import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  CORS_ORIGIN: z.string().default('http://localhost:5173,http://127.0.0.1:5173'),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  JWT_SECRET: z.string().min(16, 'JWT_SECRET must be at least 16 characters'),
  JWT_EXPIRES_IN: z.string().default('8h'),
  GITHUB_ASSETS_TOKEN: z.string().optional().default(''),
  GITHUB_ASSETS_ALLOWED_OWNERS: z.string().optional().default(''),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment variables:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

const corsOrigins = parsed.data.CORS_ORIGIN.split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

if (parsed.data.NODE_ENV === 'production') {
  if (parsed.data.JWT_SECRET.length < 32) {
    console.error('JWT_SECRET must be at least 32 characters in production');
    process.exit(1);
  }
  if (corsOrigins.length === 0 || corsOrigins.includes('*')) {
    console.error('CORS_ORIGIN must list explicit origins (no wildcard *) in production');
    process.exit(1);
  }
}

export const env = {
  ...parsed.data,
  corsOrigins,
  allowedGithubOwners: parsed.data.GITHUB_ASSETS_ALLOWED_OWNERS.split(',')
    .map((owner) => owner.trim().toLowerCase())
    .filter(Boolean),
};
