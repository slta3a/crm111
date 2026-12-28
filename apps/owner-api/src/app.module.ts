import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { JwtModule } from '@nestjs/jwt';
import { EnvModule, EnvService } from './config/env.service';
import { OwnerPrismaModule } from './common/owner-prisma.module';
import { OwnerAuthGuard } from './common/owner-auth.guard';
import { OwnerAuditService } from './common/owner-audit.service';
import { OwnerCryptoService } from './common/owner-crypto.service';
import { OwnerAuthController } from './modules/auth/owner-auth.controller';
import { OwnerAuthService } from './modules/auth/owner-auth.service';
import { CompaniesController } from './modules/companies/companies.controller';
import { CompaniesService } from './modules/companies/companies.service';
import { PaymentsController } from './modules/payments/payments.controller';
import { PaymentsService } from './modules/payments/payments.service';
import { NotificationService } from './modules/payments/notification.service';
import { StatsController } from './modules/stats/stats.controller';
import { StatsService } from './modules/stats/stats.service';
import { OwnerAuditController } from './modules/audit/owner-audit.controller';

@Module({
  imports: [
    EnvModule,
    OwnerPrismaModule,
    ThrottlerModule.forRoot([
      { name: 'default', ttl: 60_000, limit: 300 },
    ]),
    JwtModule.registerAsync({
      useFactory: (env: EnvService) => ({ secret: env.jwtSecret }),
      inject: [EnvService],
    }),
  ],
  controllers: [
    OwnerAuthController,
    CompaniesController,
    PaymentsController,
    StatsController,
    OwnerAuditController,
  ],
  providers: [
    OwnerAuthService,
    CompaniesService,
    PaymentsService,
    NotificationService,
    StatsService,
    OwnerAuditService,
    OwnerCryptoService,
    // Rate limiting is disabled in the test environment (the suites issue
    // many logins per minute on purpose); production keeps the strict limits.
    ...(process.env.NODE_ENV === 'test'
      ? []
      : [{ provide: APP_GUARD, useClass: ThrottlerGuard }]),
    { provide: APP_GUARD, useClass: OwnerAuthGuard },
  ],
})
export class AppModule {}
