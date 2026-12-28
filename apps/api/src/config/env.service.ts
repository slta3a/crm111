import { Global, Injectable, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { validateEnv, type Env } from './env';

/**
 * Typed, validated environment access.
 * `validateEnv` runs at ConfigModule boot and kills the process on any
 * invalid/missing variable — fail fast, never run with a broken config.
 */
@Injectable()
export class EnvService {
  constructor(private readonly config: ConfigService<Env, true>) {}

  get nodeEnv(): 'development' | 'production' | 'test' { return this.config.get('NODE_ENV', { infer: true })!; }
  get apiPort(): number { return this.config.get('API_PORT', { infer: true })!; }
  get databaseUrl(): string { return this.config.get('DATABASE_URL', { infer: true })!; }
  get redisUrl(): string | undefined { return this.config.get('REDIS_URL', { infer: true }) || undefined; }
  get jwtAccessSecret(): string { return this.config.get('JWT_ACCESS_SECRET', { infer: true })!; }
  get jwtAccessTtlSeconds(): number { return this.config.get('JWT_ACCESS_TTL_SECONDS', { infer: true })!; }
  get refreshTokenTtlDays(): number { return this.config.get('REFRESH_TOKEN_TTL_DAYS', { infer: true })!; }
  get cookieDomain(): string | undefined { return this.config.get('COOKIE_DOMAIN', { infer: true }) || undefined; }
  get cookieSecure(): boolean { return this.config.get('COOKIE_SECURE', { infer: true })!; }
  get encryptionKey(): string { return this.config.get('APP_ENCRYPTION_KEY', { infer: true })!; }
  get auditHashPepper(): string { return this.config.get('AUDIT_HASH_PEPPER', { infer: true })!; }
  get corsOrigins(): string[] {
    return this.config
      .get('CORS_ORIGINS', { infer: true })!
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  get publicWebUrl(): string { return this.config.get('PUBLIC_WEB_URL', { infer: true })!; }
  get storageDir(): string { return this.config.get('STORAGE_DIR', { infer: true })!; }
  get maxUploadMb(): number { return this.config.get('MAX_UPLOAD_MB', { infer: true })!; }
  get maxUploadBytes(): number { return this.maxUploadMb * 1024 * 1024; }
  get trialDays(): number { return this.config.get('TRIAL_DAYS', { infer: true })!; }
  get trialImportExportLimit(): number { return this.config.get('TRIAL_IMPORT_EXPORT_LIMIT', { infer: true })!; }
  get extraUserPriceEgp(): number { return this.config.get('EXTRA_USER_PRICE_EGP', { infer: true })!; }
  get extraUserThreshold(): number { return this.config.get('EXTRA_USER_THRESHOLD', { infer: true })!; }
  get volumeTiersJson(): string | undefined { return this.config.get('VOLUME_TIERS', { infer: true }) || undefined; }
  get ownerNotifyEmail(): string | undefined { return this.config.get('OWNER_NOTIFY_EMAIL', { infer: true }) || undefined; }
  get smtpUrl(): string | undefined { return this.config.get('SMTP_URL', { infer: true }) || undefined; }
  get instapayAccountName(): string | undefined { return this.config.get('INSTAPAY_ACCOUNT_NAME', { infer: true }) || undefined; }
  get instapayAccountNumber(): string | undefined { return this.config.get('INSTAPAY_ACCOUNT_NUMBER', { infer: true }) || undefined; }
  get instapayBankName(): string | undefined { return this.config.get('INSTAPAY_BANK_NAME', { infer: true }) || undefined; }
  get aiProvider(): 'none' | 'openai-compatible' { return this.config.get('AI_PROVIDER', { infer: true })!; }
  get aiBaseUrl(): string | undefined { return this.config.get('AI_BASE_URL', { infer: true }) || undefined; }
  get aiApiKey(): string | undefined { return this.config.get('AI_API_KEY', { infer: true }) || undefined; }
  get aiModel(): string | undefined { return this.config.get('AI_MODEL', { infer: true }) || undefined; }
  get swaggerEnabled(): boolean { return this.config.get('SWAGGER_ENABLED', { infer: true })!; }
}

@Global()
@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true, validate: validateEnv })],
  providers: [EnvService],
  exports: [EnvService],
})
export class EnvModule {}
