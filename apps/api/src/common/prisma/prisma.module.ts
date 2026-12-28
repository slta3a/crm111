import { Global, Injectable, Module, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient, Prisma } from '@prisma/client';
import { EnvService } from '../../config/env.service';

/**
 * Prisma access with a tenant-scoped transaction helper.
 *
 * `withTenant()` opens a transaction, sets the `app.tenant_id` GUC
 * (transaction-scoped) and runs the callback inside it. Row-Level Security
 * policies (see packages/db/prisma/sql/post-migrate.sql) make every query on
 * the jewel tables (leads, lead_notes, lead_activities, lead_assignments,
 * distribution_events, call_records, units) return ZERO rows unless the
 * tenant id matches — a second, database-level isolation wall behind the
 * service-layer scoping.
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  constructor(env: EnvService) {
    super({ datasources: { db: { url: env.databaseUrl } } });
  }

  async onModuleInit(): Promise<void> {
    await this.$connect();
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }

  async withTenant<T>(
    tenantId: string,
    fn: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return this.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenantId}, true)`;
      return fn(tx);
    });
  }
}

@Global()
@Module({
  providers: [PrismaService],
  exports: [PrismaService],
})
export class PrismaModule {}
