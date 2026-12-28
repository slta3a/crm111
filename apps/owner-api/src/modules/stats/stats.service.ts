import { Injectable } from '@nestjs/common';
import { OwnerPrismaService } from '../../common/owner-prisma.module';

/** Platform-wide dashboard KPIs for the owner console. */
@Injectable()
export class StatsService {
  constructor(private readonly prisma: OwnerPrismaService) {}

  async dashboard() {
    const now = new Date();
    const [
      totalCompanies,
      activeSubscriptions,
      trialAccounts,
      expiredSubscriptions,
      suspendedCompanies,
      pendingPayments,
      totalUsers,
      totalUnits,
      storage,
      activeSubs,
    ] = await Promise.all([
      this.prisma.tenant.count(),
      this.prisma.subscription.count({ where: { status: 'ACTIVE', expiresAt: { gt: now } } }),
      this.prisma.tenant.count({ where: { status: 'TRIAL' } }),
      this.prisma.subscription.count({ where: { status: 'EXPIRED' } }),
      this.prisma.tenant.count({ where: { status: 'SUSPENDED' } }),
      this.prisma.payment.count({ where: { status: 'PENDING' } }),
      this.prisma.user.count(),
      this.prisma.unit.count({ where: { deletedAt: null } }),
      this.prisma.storageUsage.aggregate({ _sum: { bytesUsed: true } }),
      this.prisma.subscription.findMany({
        where: { status: 'ACTIVE', expiresAt: { gt: now } },
        select: { pricePaidEgp: true, durationMonths: true },
      }),
    ]);

    // MRR: monthly-equivalent of every active paid subscription
    const monthlyRecurringRevenue = activeSubs.reduce(
      (sum, s) => sum + Number(s.pricePaidEgp ?? 0) / Math.max(1, s.durationMonths),
      0,
    );

    // upcoming expiries (7 days) for the notification feed
    const expiringSoon = await this.prisma.subscription.findMany({
      where: { status: 'ACTIVE', expiresAt: { gt: now, lt: new Date(now.getTime() + 7 * 86400000) } },
      include: { tenant: { select: { name: true } } },
      orderBy: { expiresAt: 'asc' },
      take: 20,
    });

    return {
      kpis: {
        totalCompanies,
        activeSubscriptions,
        trialAccounts,
        expiredSubscriptions,
        suspendedCompanies,
        pendingPayments,
        totalUsers,
        totalUnits,
        storageBytes: Number(storage._sum.bytesUsed ?? 0),
        monthlyRecurringRevenue: Math.round(monthlyRecurringRevenue),
      },
      expiringSoon: expiringSoon.map((s) => ({
        tenantId: s.tenantId,
        companyName: s.tenant.name,
        expiresAt: s.expiresAt,
      })),
    };
  }
}
