import { Global, Injectable, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { validateOwnerEnv, type OwnerEnv } from './env';

@Injectable()
export class EnvService {
  constructor(private readonly config: ConfigService<OwnerEnv, true>) {}

  get nodeEnv(): 'development' | 'production' | 'test' { return this.config.get('NODE_ENV', { infer: true })!; }
  get ownerApiPort(): number { return this.config.get('OWNER_API_PORT', { infer: true })!; }
  get ownerDatabaseUrl(): string { return this.config.get('OWNER_DATABASE_URL', { infer: true })!; }
  get jwtSecret(): string { return this.config.get('OWNER_JWT_ACCESS_SECRET', { infer: true })!; }
  get accessTokenTtlSeconds(): number { return this.config.get('OWNER_JWT_ACCESS_TTL_SECONDS', { infer: true })!; }
  get refreshTokenTtlDays(): number { return this.config.get('OWNER_REFRESH_TOKEN_TTL_DAYS', { infer: true })!; }
  get ownerIpAllowlist(): string[] {
    return (this.config.get('OWNER_IP_ALLOWLIST', { infer: true }) ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  get publicOwnerUrl(): string { return this.config.get('PUBLIC_OWNER_URL', { infer: true })!; }
  get cookieSecure(): boolean { return this.config.get('COOKIE_SECURE', { infer: true })!; }
  get cookieDomain(): string | undefined { return this.config.get('COOKIE_DOMAIN', { infer: true }) || undefined; }
  get encryptionKey(): string { return this.config.get('APP_ENCRYPTION_KEY', { infer: true })!; }
  get auditHashPepper(): string { return this.config.get('AUDIT_HASH_PEPPER', { infer: true })!; }
  get storageDir(): string { return this.config.get('STORAGE_DIR', { infer: true })!; }
}

@Global()
@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true, validate: validateOwnerEnv })],
  providers: [EnvService],
  exports: [EnvService],
})
export class EnvModule {}
