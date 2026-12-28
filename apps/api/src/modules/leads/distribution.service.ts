import { Injectable, Logger } from '@nestjs/common';
import { pickAssignee, type DistributionCandidate } from '@insent/shared';
import { PrismaService } from '../../common/prisma/prisma.module';
import { NotificationService } from '../../common/notifications/notification.service';

/**
 * Smart lead distribution: automatic assignment of new leads to sales
 * employees based on the tenant's strategy (round-robin / weighted),
 * daily quotas, per-user weights and optional project caps.
 * The pure selection algorithm is unit-tested in @insent/shared.
 */
@Injectable()
export class DistributionService {
  private readonly logger = new Logger(DistributionService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationService,
  ) {}

  /** Assign one lead automatically; returns the chosen user id or null. */
  async assignLead(tenantId: string, leadId: string, reason = 'NEW_LEAD'): Promise<string | null> {
    const config = await this.prisma.distributionConfig.findUnique({ where: { tenantId } });
    if (!config?.isEnabled) return null;

    const quotas = await this.prisma.distributionQuota.findMany({
      where: { configId: config.id },
      include: { user: { select: { id: true, status: true, role: true } } },
    });

    const dayStart = new Date();
    dayStart.setHours(0, 0, 0, 0);

    const candidates: DistributionCandidate[] = await Promise.all(
      quotas
        .filter((q) => q.user.status === 'ACTIVE' && q.user.role === 'SALES' && q.isActive)
        .map(async (q) => {
          const assignedToday = await this.prisma.distributionEvent.count({
            where: { tenantId, assignedTo: q.userId, reason, createdAt: { gte: dayStart } },
          });
          return {
            userId: q.userId,
            active: q.isActive,
            dailyQuota: q.dailyQuota,
            dailyAssigned: assignedToday,
            weight: q.weight,
          };
        }),
    );

    const chosen = pickAssignee(candidates, {
      strategy: config.strategy,
      lastAssignedUserId: config.lastAssignedUserId,
      respectQuotas: config.respectQuotas,
    });
    if (!chosen) {
      this.logger.warn(`distribution: no available candidate for tenant ${tenantId} — lead left unassigned`);
      await this.notifications.notifyTenantAdmins({
        tenantId,
        type: 'AUTOMATION',
        title: 'تعذر التوزيع التلقائي',
        body: 'لا يوجد مندوب متاح لتوزيع العميل الجديد — يرجى الإسناد اليدوي.',
      });
      return null;
    }

    const manager = await this.prisma.user.findFirst({
      where: { id: chosen, managerId: { not: null } },
      select: { managerId: true },
    });

    await this.prisma.withTenant(tenantId, async (tx) => {
      await tx.lead.update({
        where: { id: leadId },
        data: { assignedSalesId: chosen, assignedManagerId: manager?.managerId ?? null },
      });
      await tx.leadAssignment.create({
        data: { tenantId, leadId, toUserId: chosen, reason: `auto:${config.strategy}` },
      });
      await tx.leadActivity.create({
        data: { tenantId, leadId, type: 'ASSIGNED', after: { assignedSalesId: chosen, strategy: config.strategy } },
      });
      await tx.distributionEvent.create({
        data: { tenantId, leadId, assignedTo: chosen, strategy: config.strategy, reason },
      });
    });

    await this.prisma.distributionConfig.update({
      where: { tenantId },
      data: { lastAssignedUserId: chosen, lastAssignedAt: new Date() },
    });

    const lead = await this.prisma.withTenant(tenantId, (tx) =>
      tx.lead.findUnique({ where: { id: leadId }, select: { fullName: true } }),
    );
    await this.notifications.notifyUsers({
      tenantId,
      userIds: [chosen],
      type: 'LEAD_ASSIGNED',
      title: 'تم إسناد عميل جديد إليك',
      body: `تم إسناد العميل ${lead?.fullName ?? ''} إليك تلقائياً.`,
      entity: 'lead',
      entityId: leadId,
    });
    return chosen;
  }

  /**
   * SLA enforcement: reassign leads that were never contacted within the
   * configured SLA window. Runs from the jobs scheduler.
   */
  async reassignOverdueForTenant(tenantId: string): Promise<number> {
    const config = await this.prisma.distributionConfig.findUnique({ where: { tenantId } });
    if (!config?.isEnabled || !config.slaHours) return 0;

    const cutoff = new Date(Date.now() - config.slaHours * 3600 * 1000);
    const breached = await this.prisma.withTenant(tenantId, (tx) =>
      tx.lead.findMany({
        where: {
          status: { in: ['NEW', 'CONTACTED'] },
          lastContactedAt: null,
          createdAt: { lt: cutoff },
          deletedAt: null,
        },
        select: { id: true, assignedSalesId: true },
        take: 50,
      }),
    );

    let moved = 0;
    for (const lead of breached) {
      const chosen = await this.assignLead(tenantId, lead.id, 'SLA_BREACH');
      if (chosen && chosen !== lead.assignedSalesId) moved += 1;
    }
    return moved;
  }
}
