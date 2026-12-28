import { computeAuditHash } from '@insent/shared';
import type { Prisma } from '@prisma/client';
import { Injectable, Logger } from '@nestjs/common';
import { OwnerPrismaService } from './owner-prisma.module';
import { EnvService } from '../config/env.service';

export interface OwnerAuditEntry {
  ownerId: string;
  action: string;
  entity: string;
  entityId?: string | null;
  before?: unknown;
  after?: unknown;
  ip?: string | null;
}

/** Owner-console audit trail — same tamper-evident scheme as the main API. */
@Injectable()
export class OwnerAuditService {
  private readonly logger = new Logger(OwnerAuditService.name);

  constructor(
    private readonly prisma: OwnerPrismaService,
    private readonly env: EnvService,
  ) {}

  async log(entry: OwnerAuditEntry): Promise<void> {
    try {
      const createdAt = new Date();
      const hash = computeAuditHash(this.env.auditHashPepper, {
        tenantId: null,
        actorType: 'OWNER',
        actorId: entry.ownerId,
        action: entry.action,
        entity: entry.entity,
        entityId: entry.entityId ?? null,
        before: entry.before ?? null,
        after: entry.after ?? null,
        createdAt: createdAt.toISOString(),
      });
      await this.prisma.auditLog.create({
        data: {
          actorType: 'OWNER',
          actorId: entry.ownerId,
          action: entry.action,
          entity: entry.entity,
          entityId: entry.entityId ?? null,
          before: (entry.before ?? undefined) as Prisma.InputJsonValue | undefined,
          after: (entry.after ?? undefined) as Prisma.InputJsonValue | undefined,
          ip: entry.ip ?? null,
          hash,
          createdAt,
        },
      });
    } catch (err) {
      this.logger.error(`owner audit write failed for ${entry.action}: ${err instanceof Error ? err.message : err}`);
    }
  }
}
