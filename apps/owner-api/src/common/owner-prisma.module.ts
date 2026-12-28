import { Global, Injectable, Module, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { EnvService } from '../config/env.service';

/**
 * Owner realm database access — connects with the dedicated `insent_owner`
 * role whose grants cover ONLY platform tables (tenants, subscriptions,
 * payments, usage counters, notifications, audit_logs).
 */
@Injectable()
export class OwnerPrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  constructor(env: EnvService) {
    super({ datasources: { db: { url: env.ownerDatabaseUrl } } });
  }
  async onModuleInit(): Promise<void> {
    await this.$connect();
  }
  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}

@Global()
@Module({
  providers: [OwnerPrismaService],
  exports: [OwnerPrismaService],
})
export class OwnerPrismaModule {}
