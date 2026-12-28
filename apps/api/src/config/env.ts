import { z } from 'zod';

/**
 * Fail-fast environment validation. The process refuses to boot with an
 * invalid/incomplete configuration instead of failing later at runtime.
 */

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  API_PORT: z.coerce.number().int().default(4000),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),

  DATABASE_URL: z.string().url(),
  DATABASE_URL_MIGRATIONS: z.string().url().optional(),
  OWNER_DATABASE_URL: z.string().url().optional(),
  SYSTEM_DATABASE_URL: z.string().url().optional(),
  REDIS_URL: z.string().optional().or(z.literal('')),

  JWT_ACCESS_SECRET: z.string().min(32),
  JWT_ACCESS_TTL_SECONDS: z.coerce.number().int().default(900),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().default(14),
  OWNER_JWT_ACCESS_SECRET: z.string().min(32),
  OWNER_JWT_ACCESS_TTL_SECONDS: z.coerce.number().int().default(600),

  COOKIE_DOMAIN: z.string().optional().or(z.literal('')),
  COOKIE_SECURE: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),

  APP_ENCRYPTION_KEY: z.string().regex(/^[0-9a-fA-F]{64}$/, 'APP_ENCRYPTION_KEY must be 64 hex chars (32 bytes)'),
  AUDIT_HASH_PEPPER: z.string().regex(/^[0-9a-fA-F]{64}$/, 'AUDIT_HASH_PEPPER must be 64 hex chars (32 bytes)'),

  CORS_ORIGINS: z.string().default('http://localhost:3000'),
  PUBLIC_WEB_URL: z.string().url().default('http://localhost:3000'),
  PUBLIC_OWNER_URL: z.string().url().default('http://localhost:3001'),
  PUBLIC_SITE_URL: z.string().url().default('http://localhost:3002'),

  STORAGE_DIR: z.string().default('./storage'),
  MAX_UPLOAD_MB: z.coerce.number().int().default(10),

  TRIAL_DAYS: z.coerce.number().int().default(14),
  TRIAL_IMPORT_EXPORT_LIMIT: z.coerce.number().int().default(2),
  EXTRA_USER_PRICE_EGP: z.coerce.number().int().default(100),
  EXTRA_USER_THRESHOLD: z.coerce.number().int().default(30),
  VOLUME_TIERS: z.string().optional().or(z.literal('')),

  OWNER_IP_ALLOWLIST: z.string().optional().or(z.literal('')),
  OWNER_NOTIFY_EMAIL: z.string().email().optional().or(z.literal('')),
  SMTP_URL: z.string().optional().or(z.literal('')),

  INSTAPAY_ACCOUNT_NAME: z.string().optional().or(z.literal('')),
  INSTAPAY_ACCOUNT_NUMBER: z.string().optional().or(z.literal('')),
  INSTAPAY_BANK_NAME: z.string().optional().or(z.literal('')),

  AI_PROVIDER: z.enum(['none', 'openai-compatible']).default('none'),
  AI_BASE_URL: z.string().optional().or(z.literal('')),
  AI_API_KEY: z.string().optional().or(z.literal('')),
  AI_MODEL: z.string().optional().or(z.literal('')),

  SWAGGER_ENABLED: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
});

export type Env = z.infer<typeof envSchema>;

export function validateEnv(config: Record<string, unknown>): Env {
  const parsed = envSchema.safeParse(config);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `  ${i.path.join('.') || '(root)'}: ${i.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  return parsed.data;
}
