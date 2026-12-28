import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  OWNER_API_PORT: z.coerce.number().int().default(4100),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),

  // The owner realm connects with its OWN least-privilege database role
  // (insent_owner — grants limited to platform tables, BYPASSRLS).
  OWNER_DATABASE_URL: z.string().url(),

  OWNER_JWT_ACCESS_SECRET: z.string().min(32),
  OWNER_JWT_ACCESS_TTL_SECONDS: z.coerce.number().int().default(600),
  OWNER_REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().default(7),

  OWNER_IP_ALLOWLIST: z.string().optional().or(z.literal('')),
  PUBLIC_OWNER_URL: z.string().url().default('http://localhost:3001'),
  COOKIE_SECURE: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
  COOKIE_DOMAIN: z.string().optional().or(z.literal('')),

  APP_ENCRYPTION_KEY: z.string().regex(/^[0-9a-fA-F]{64}$/),
  AUDIT_HASH_PEPPER: z.string().regex(/^[0-9a-fA-F]{64}$/),

  STORAGE_DIR: z.string().default('./storage'),
});

export type OwnerEnv = z.infer<typeof envSchema>;

export function validateOwnerEnv(config: Record<string, unknown>): OwnerEnv {
  const parsed = envSchema.safeParse(config);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `  ${i.path.join('.') || '(root)'}: ${i.message}`)
      .join('\n');
    throw new Error(`Invalid OWNER API environment configuration:\n${issues}`);
  }
  return parsed.data;
}
