import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.module';
import { ScopeService } from '../../common/guards/scope.service';
import type { AuthUser } from '../../common/decorators/auth.decorators';

export const ReportQuerySchema = z.object({
  period: z
    .enum(['today', 'yesterday', 'week', 'month', 'custom'])
    .default('today'),
  from: z.string().optional(),
  to: z.string().optional(),
});

type ReportQuery = z.infer<typeof ReportQuerySchema>;

function periodRange(query: ReportQuery): { from: Date; to: Date; prevFrom: Date; prevTo: Date } {
  const now = new Date();
  const startOfDay = (d: Date) => {
    const x = new Date(d);
    x.setHours(0, 0, 0, 0);
    return x;
  };
  switch (query.period) {
    case 'yesterday': {
      const from = new Date(startOfDay(now).getTime() - 24 * 3600 * 1000);
      const to = startOfDay(now);
      return { from, to, prevFrom: new Date(from.getTime() - 24 * 3600 * 1000), prevTo: from };
    }
    case 'week': {
      const to = startOfDay(now);
      const from = new Date(to.getTime() - 6 * 24 * 3600 * 1000);
      return { from, to, prevFrom: new Date(from.getTime() - 7 * 24 * 3600 * 1000), prevTo: from };
    }
    case 'month': {
      const to = startOfDay(now);
      const from = new Date(to.getTime() - 29 * 24 * 3600 * 1000);
      return { from, to, prevFrom: new Date(from.getTime() - 30 * 24 * 3600 * 1000), prevTo: from };
    }
    case 'custom': {
      const from = query.from ? new Date(query.from) : new Date(Date.now() - 7 * 24 * 3600 * 1000);
      const to = query.to ? new Date(`${query.to.slice(0, 10)}T23:59:59`) : now;
      const span = Math.max(3600 * 1000, to.getTime() - from.getTime());
      return { from, to, prevFrom: new Date(from.getTime() - span), prevTo: from };
    }
    default: {
      // today
      const from = startOfDay(now);
      const to = now;
      return { from, to, prevFrom: new Date(from.getTime() - 24 * 3600 * 1000), prevTo: from };
    }
  }
}

@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scope: ScopeService,
  ) {}

  /** Role-scoped dashboard: KPIs, funnel, sources, leaderboard, daily series. */
  async dashboard(query: ReportQuery, user: AuthUser) {
    const { from, to } = periodRange(query);
    const leadScope = await this.scope.leadScope(user);
    const where: Prisma.LeadWhereInput = {
      ...leadScope,
      deletedAt: null,
      createdAt: { gte: from, lte: to },
    };

    const [
      byStatus,
      totalLeads,
      responseAgg,
      siteVisits,
      sources,
      dailySeries,
      leaderboard,
    ] = await Promise.all([
      this.prisma.withTenant(user.tenantId, (tx) =>
        tx.lead.groupBy({ by: ['status'], where, _count: { _all: true } }),
      ),
      this.prisma.withTenant(user.tenantId, (tx) => tx.lead.count({ where })),
      this.prisma.withTenant(user.tenantId, async (tx) => {
        const rows = await tx.lead.findMany({
          where: { ...where, firstResponseAt: { not: null }, createdAt: { not: undefined } },
          select: { createdAt: true, firstResponseAt: true },
          take: 5000,
        });
        if (rows.length === 0) return null;
        const totalMinutes =
          rows.reduce((s, r) => s + (r.firstResponseAt!.getTime() - r.createdAt.getTime()), 0) / rows.length;
        return totalMinutes / 60000;
      }),
      this.prisma.withTenant(user.tenantId, (tx) =>
        tx.lead.count({ where: { ...leadScope, deletedAt: null, status: 'SITE_VISIT', updatedAt: { gte: from, lte: to } } }),
      ),
      this.sourcePerformance(from, to, user),
      this.prisma.withTenant(user.tenantId, async (tx) => {
        const rows = await tx.lead.findMany({
          where,
          select: { createdAt: true },
          take: 10000,
        });
        const buckets = new Map<string, number>();
        for (const r of rows) {
          const key = r.createdAt.toISOString().slice(0, 10);
          buckets.set(key, (buckets.get(key) ?? 0) + 1);
        }
        return [...buckets.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, count]) => ({ date, count }));
      }),
      this.leaderboard(from, to, user),
    ]);

    const statusCount = Object.fromEntries(byStatus.map((g) => [g.status, g._count._all]));
    const sum = (keys: string[]) => keys.reduce((s, k) => s + (statusCount[k] ?? 0), 0);
    const contacted = sum(['CONTACTED', 'QUALIFIED', 'UNQUALIFIED', 'FOLLOW_UP', 'SITE_VISIT', 'BOOKING', 'CONTRACT', 'REJECTED']);
    const won = sum(['BOOKING', 'CONTRACT']);

    return {
      period: { from, to },
      kpis: {
        totalLeads,
        newLeads: statusCount.NEW ?? 0,
        contactedLeads: contacted,
        qualifiedLeads: statusCount.QUALIFIED ?? 0,
        followUpsDue: statusCount.FOLLOW_UP ?? 0,
        overdueLeads: await this.prisma.withTenant(user.tenantId, (tx) =>
          tx.lead.count({
            where: { ...leadScope, deletedAt: null, status: { in: ['FOLLOW_UP', 'SITE_VISIT'] }, nextFollowUpAt: { lt: new Date() } },
          }),
        ),
        bookings: statusCount.BOOKING ?? 0,
        contracts: statusCount.CONTRACT ?? 0,
        rejectedLeads: (statusCount.REJECTED ?? 0) + (statusCount.UNQUALIFIED ?? 0),
        unqualifiedLeads: statusCount.UNQUALIFIED ?? 0,
        siteVisits,
        conversionRate: totalLeads > 0 ? Math.round((won / totalLeads) * 1000) / 10 : 0,
        avgResponseMinutes: responseAgg !== null ? Math.round(responseAgg) : null,
      },
      funnel: [
        { stage: 'leads', count: totalLeads },
        { stage: 'contacted', count: contacted },
        { stage: 'qualified', count: statusCount.QUALIFIED ?? 0 },
        { stage: 'siteVisit', count: statusCount.SITE_VISIT ?? 0 },
        { stage: 'booking', count: statusCount.BOOKING ?? 0 },
        { stage: 'contract', count: statusCount.CONTRACT ?? 0 },
      ],
      sources,
      dailySeries,
      leaderboard,
    };
  }

  /** Sentiment & source analytics with previous-period comparison. */
  async sourceAnalytics(query: ReportQuery, user: AuthUser) {
    const { from, to, prevFrom, prevTo } = periodRange(query);
    const [current, previous] = await Promise.all([
      this.sourcePerformance(from, to, user),
      this.sourcePerformance(prevFrom, prevTo, user),
    ]);
    return { period: { from, to }, current, previous };
  }

  private async sourcePerformance(from: Date, to: Date, user: AuthUser) {
    const leadScope = await this.scope.leadScope(user);
    const rows = await this.prisma.withTenant(user.tenantId, async (tx) =>
      tx.lead.findMany({
        where: { ...leadScope, deletedAt: null, createdAt: { gte: from, lte: to } },
        select: { status: true, source: { select: { id: true, key: true, nameAr: true, nameEn: true } } },
        take: 20000,
      }),
    );
    const bySource = new Map<
      string,
      { sourceId: string; sourceKey: string; nameAr: string; nameEn: string; leads: number; interested: number; notInterested: number; contacted: number; bookings: number; contracts: number }
    >();
    for (const r of rows) {
      const entry =
        bySource.get(r.source.id) ??
        {
          sourceId: r.source.id, sourceKey: r.source.key, nameAr: r.source.nameAr, nameEn: r.source.nameEn,
          leads: 0, interested: 0, notInterested: 0, contacted: 0, bookings: 0, contracts: 0,
        };
      entry.leads += 1;
      if (['CONTACTED', 'QUALIFIED', 'FOLLOW_UP', 'SITE_VISIT', 'BOOKING', 'CONTRACT'].includes(r.status)) entry.contacted += 1;
      if (['QUALIFIED', 'SITE_VISIT', 'BOOKING', 'CONTRACT'].includes(r.status)) entry.interested += 1;
      if (['REJECTED', 'UNQUALIFIED'].includes(r.status)) entry.notInterested += 1;
      if (r.status === 'BOOKING') entry.bookings += 1;
      if (r.status === 'CONTRACT') entry.contracts += 1;
      bySource.set(r.source.id, entry);
    }
    return [...bySource.values()].map((s) => ({
      ...s,
      contactRate: s.leads > 0 ? Math.round((s.contacted / s.leads) * 1000) / 10 : 0,
      conversionRate: s.leads > 0 ? Math.round(((s.bookings + s.contracts) / s.leads) * 1000) / 10 : 0,
    }));
  }

  /** Team leaderboard — respects the caller's scope. */
  private async leaderboard(from: Date, to: Date, user: AuthUser) {
    const ids = await this.scope.visibleUserIds(user);
    if (ids && ids.length === 0) return [];
    const users = await this.prisma.user.findMany({
      where: { tenantId: user.tenantId, status: 'ACTIVE', ...(ids ? { id: { in: ids } } : {}), role: { in: ['SALES', 'MANAGER'] } },
      select: { id: true, fullName: true, role: true },
    });

    const rows = await Promise.all(
      users.map(async (u) => {
        const scopeForUser: Prisma.LeadWhereInput =
          user.role === 'COMPANY_ADMIN'
            ? { assignedSalesId: u.id }
            : { assignedSalesId: u.id };
        const [leads, contacted, bookings, contracts, tasksDone] = await Promise.all([
          this.prisma.withTenant(user.tenantId, (tx) =>
            tx.lead.count({ where: { ...scopeForUser, deletedAt: null, createdAt: { gte: from, lte: to } } }),
          ),
          this.prisma.withTenant(user.tenantId, (tx) =>
            tx.lead.count({
              where: { ...scopeForUser, deletedAt: null, lastContactedAt: { gte: from, lte: to } },
            }),
          ),
          this.prisma.withTenant(user.tenantId, (tx) =>
            tx.lead.count({ where: { ...scopeForUser, deletedAt: null, status: 'BOOKING', updatedAt: { gte: from, lte: to } } }),
          ),
          this.prisma.withTenant(user.tenantId, (tx) =>
            tx.lead.count({ where: { ...scopeForUser, deletedAt: null, status: 'CONTRACT', updatedAt: { gte: from, lte: to } } }),
          ),
          this.prisma.task.count({
            where: { tenantId: user.tenantId, assigneeId: u.id, status: 'DONE', completedAt: { gte: from, lte: to } },
          }),
        ]);
        const score = leads * 1 + contacted * 2 + bookings * 5 + contracts * 8 + tasksDone * 1;
        return { userId: u.id, fullName: u.fullName, role: u.role, leads, contacted, bookings, contracts, tasksDone, score };
      }),
    );
    return rows.sort((a, b) => b.score - a.score).slice(0, 20);
  }

  /** Sales / team performance report. */
  async performance(query: ReportQuery, user: AuthUser) {
    const { from, to } = periodRange(query);
    return {
      period: { from, to },
      leaderboard: await this.leaderboard(from, to, user),
    };
  }

  /** Lost-lead reasons report. */
  async lostReasons(query: ReportQuery, user: AuthUser) {
    const { from, to } = periodRange(query);
    const leadScope = await this.scope.leadScope(user);
    const rows = await this.prisma.withTenant(user.tenantId, (tx) =>
      tx.lead.findMany({
        where: { ...leadScope, deletedAt: null, status: { in: ['REJECTED', 'UNQUALIFIED'] }, updatedAt: { gte: from, lte: to } },
        select: { lostReason: true, status: true },
        take: 10000,
      }),
    );
    const counts = new Map<string, number>();
    for (const r of rows) {
      const key = r.lostReason?.trim() || 'غير محدد';
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return {
      period: { from, to },
      items: [...counts.entries()].map(([reason, count]) => ({ reason, count })).sort((a, b) => b.count - a.count),
    };
  }

  /** Follow-up efficiency: due vs completed follow-ups. */
  async followUpEfficiency(query: ReportQuery, user: AuthUser) {
    const { from, to } = periodRange(query);
    const leadScope = await this.scope.leadScope(user);
    const taskScope = await this.scope.taskScope(user);
    const [dueTasks, doneTasks, lateFollowUps] = await Promise.all([
      this.prisma.task.count({
        where: { ...taskScope, type: { in: ['FOLLOW_UP_CALL', 'SITE_VISIT'] }, dueAt: { gte: from, lte: to } },
      }),
      this.prisma.task.count({
        where: { ...taskScope, type: { in: ['FOLLOW_UP_CALL', 'SITE_VISIT'] }, status: 'DONE', completedAt: { gte: from, lte: to } },
      }),
      this.prisma.withTenant(user.tenantId, (tx) =>
        tx.lead.count({
          where: { ...leadScope, deletedAt: null, status: { in: ['FOLLOW_UP', 'SITE_VISIT'] }, nextFollowUpAt: { lt: new Date() } },
        }),
      ),
    ]);
    return {
      period: { from, to },
      dueTasks,
      doneTasks,
      completionRate: dueTasks > 0 ? Math.round((doneTasks / dueTasks) * 1000) / 10 : 0,
      lateFollowUps,
    };
  }
}
