import 'dotenv/config';
import path from 'node:path';
import fs from 'node:fs';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  PUBLIC_URL: z.string().url().default('http://localhost:5173'),
  TRUST_PROXY: z
    .string()
    .optional()
    .transform((v) => v === 'true' || v === '1'),
  DATA_DIR: z.string().default('./data'),
  MAX_PDF_MB: z.coerce.number().min(1).max(100).default(25),
  DOC_RETENTION_DAYS: z.coerce.number().int().min(1).max(365).default(30),
  SMTP_HOST: z.string().optional().default(''),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
  SMTP_SECURE: z
    .string()
    .optional()
    .transform((v) => v === 'true' || v === '1'),
  SMTP_USER: z.string().optional().default(''),
  SMTP_PASS: z.string().optional().default(''),
  SMTP_FROM: z.string().default('Sido Allekirjoitus <noreply@sido.fi>'),
  SMTP_REPLY_TO: z.string().optional().default(''),
  RESEND_API_KEY: z.string().optional().default(''),
  BREVO_API_KEY: z.string().optional().default(''),
  ALLOWED_ORIGINS: z.string().optional().default(''),
  ADMIN_TOKEN: z.string().optional().default(''),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('Virheelliset ympäristömuuttujat:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

const raw = parsed.data;
const dataDir = path.resolve(process.cwd(), raw.DATA_DIR);
const uploadsDir = path.join(dataDir, 'uploads');
const signedDir = path.join(dataDir, 'signed');
const dbPath = path.join(dataDir, 'allekirjoitus.sqlite');

for (const dir of [dataDir, uploadsDir, signedDir]) {
  fs.mkdirSync(dir, { recursive: true });
}

export const config = {
  ...raw,
  isProd: raw.NODE_ENV === 'production',
  publicUrl: raw.PUBLIC_URL.replace(/\/+$/, ''),
  dataDir,
  uploadsDir,
  signedDir,
  dbPath,
  maxPdfBytes: raw.MAX_PDF_MB * 1024 * 1024,
  emailProvider: raw.RESEND_API_KEY
    ? ('resend' as const)
    : raw.BREVO_API_KEY
      ? ('brevo' as const)
      : raw.SMTP_HOST && raw.SMTP_FROM
        ? ('smtp' as const)
        : ('none' as const),
  smtpConfigured: Boolean(raw.RESEND_API_KEY || raw.BREVO_API_KEY || (raw.SMTP_HOST && raw.SMTP_FROM)),
  allowedOrigins: raw.ALLOWED_ORIGINS
    ? raw.ALLOWED_ORIGINS.split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    : [],
};
