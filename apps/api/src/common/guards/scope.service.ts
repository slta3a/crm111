import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.module';
import type { AuthUser } from '../decorators/auth.decorators';

/**
 * ABAC row-scope builder. Applied in EVERY list/detail query so that:
 *   SALES   → only rows assigned to them
 *   MANAGER → only rows of their team (managed users) or themselves
 *   ADMIN   → the whole tenant
 * Combined with the JWT-derived tenantId (never a client-supplied one) and
 * database RLS, this is the third isolation layer.
 */
@Injectable()
export class ScopeService {
  constructor(private readonly prisma: PrismaService) {}

  /** All user ids a manager is allowed to see data for (incl. themselves); null = unrestricted (admin). */
  async visibleUserIds(user: AuthUser): Promise<string[] | null> {
    if (user.role === 'COMPANY_ADMIN') return null;
    if (user.role === 'MANAGER') {
      const team = await this.prisma.user.findMany({
        where: { tenantId: user.tenantId, status: 'ACTIVE', OR: [{ id: user.id }, { managerId: user.id }] },
        select: { id: true },
      });
      return team.map((u) => u.id);
    }
    return [user.id];
  }

  leadScope(user: AuthUser): Promise<Prisma.LeadWhereInput> {
    return this.buildLeadScope(user);
  }

  private async buildLeadScope(user: AuthUser): Promise<Prisma.LeadWhereInput> {
    if (user.role === 'COMPANY_ADMIN') return {};
    if (user.role === 'MANAGER') {
      const ids = await this.visibleUserIds(user);
      return { OR: [{ assignedSalesId: { in: ids ?? [user.id] } }, { assignedManagerId: user.id }] };
    }
    return { assignedSalesId: user.id };
  }

  async taskScope(user: AuthUser): Promise<Prisma.TaskWhereInput> {
    if (user.role === 'COMPANY_ADMIN') return {};
    const ids = await this.visibleUserIds(user);
    return { assigneeId: { in: ids ?? [user.id] } };
  }

  async calendarScope(user: AuthUser): Promise<Prisma.CalendarEventWhereInput> {
    if (user.role === 'COMPANY_ADMIN') return {};
    const ids = await this.visibleUserIds(user);
    return { userId: { in: ids ?? [user.id] } };
  }

  async dealScope(user: AuthUser): Promise<Prisma.DealWhereInput> {
    if (user.role === 'COMPANY_ADMIN') return {};
    const ids = await this.visibleUserIds(user);
    return { salesUserId: { in: ids ?? [user.id] } };
  }

  /** Audit log scope: sales see only their own actions; managers their team; admins everything. */
  async auditScope(user: AuthUser): Promise<Prisma.AuditLogWhereInput> {
    if (user.role === 'COMPANY_ADMIN') return { actorType: 'USER' };
    if (user.role === 'MANAGER') {
      const ids = await this.visibleUserIds(user);
      return { actorType: 'USER', actorId: { in: ids ?? [user.id] } };
    }
    return { actorType: 'USER', actorId: user.id };
  }

  /** Can `user` see lead rows belonging to these sales ids? (for detail authorization) */
  async canAccessLeadOf(user: AuthUser, assignedSalesId: string | null): Promise<boolean> {
    if (user.role === 'COMPANY_ADMIN') return true;
    if (user.role === 'MANAGER') {
      if (!assignedSalesId) return false;
      const ids = await this.visibleUserIds(user);
      return (ids ?? []).includes(assignedSalesId);
    }
    return assignedSalesId === user.id;
  }
}
