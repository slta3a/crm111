import { Injectable, Logger } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { computeAuditHash } from '@insent/shared';
import { PrismaService } from '../prisma/prisma.module';
import { EnvService } from '../../config/env.service';

export interface AuditEntry {
  tenantId?: string | null;
  actorType: 'USER' | 'OWNER' | 'SYSTEM';
  actorId?: string | null;
  action: string; // dot notation, e.g. "lead.reassigned"
  entity: string; // "lead", "unit", "payment", …
  entityId?: string | null;
  before?: unknown;
  after?: unknown;
  ip?: string | null;
  userAgent?: string | null;
}

/**
 * Tamper-evident, append-only audit log.
 *
 * Every row stores HMAC-SHA256(pepper, canonical-entry). The pepper lives
 * only in server config, so forged rows cannot match. The database role
 * additionally has UPDATE/DELETE revoked on audit_logs — see
 * packages/db/prisma/sql/post-migrate.sql.
 */
@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly env: EnvService,
  ) {}

  async log(entry: AuditEntry): Promise<void> {
    try {
      const createdAt = new Date();
      const hash = computeAuditHash(this.env.auditHashPepper, {
        tenantId: entry.tenantId ?? null,
        actorType: entry.actorType,
        actorId: entry.actorId ?? null,
        action: entry.action,
        entity: entry.entity,
        entityId: entry.entityId ?? null,
        before: entry.before ?? null,
        after: entry.after ?? null,
        createdAt: createdAt.toISOString(),
      });
      await this.prisma.auditLog.create({
        data: {
          tenantId: entry.tenantId ?? null,
          actorType: entry.actorType,
          actorId: entry.actorId ?? null,
          action: entry.action,
          entity: entry.entity,
          entityId: entry.entityId ?? null,
          before: (entry.before ?? undefined) as Prisma.InputJsonValue | undefined,
          after: (entry.after ?? undefined) as Prisma.InputJsonValue | undefined,
          ip: entry.ip ?? null,
          userAgent: entry.userAgent ?? null,
          hash,
          createdAt,
        },
      });
    } catch (err) {
      // Audit failures must never take down the business operation, but they
      // ARE logged loudly — they indicate tampering or a broken constraint.
      this.logger.error(`audit write failed for ${entry.action}: ${err instanceof Error ? err.message : err}`);
    }
  }

  /** Verify the full chain for a tenant (or platform-wide) — tamper detection. */
  async verifyChain(where: Prisma.AuditLogWhereInput, limit = 5000): Promise<{ checked: number; valid: boolean }> {
    const rows = await this.prisma.auditLog.findMany({ where, orderBy: { createdAt: 'asc' }, take: limit });
    for (const row of rows) {
      const expected = computeAuditHash(this.env.auditHashPepper, {
        tenantId: row.tenantId,
        actorType: row.actorType,
        actorId: row.actorId,
        action: row.action,
        entity: row.entity,
        entityId: row.entityId,
        before: row.before ?? null,
        after: row.after ?? null,
        createdAt: row.createdAt.toISOString(),
      });
      if (expected !== row.hash) return { checked: rows.length, valid: false };
    }
    return { checked: rows.length, valid: true };
  }
}
