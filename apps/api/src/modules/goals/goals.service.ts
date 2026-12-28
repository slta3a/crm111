import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { z } from 'zod';
import { PrismaService } from '../../common/prisma/prisma.module';
import { AuditService } from '../../common/audit/audit.service';
import { ScopeService } from '../../common/guards/scope.service';
import type { AuthUser } from '../../common/decorators/auth.decorators';

export const GoalSchema = z.object({
  userId: z.string().optional().nullable(),
  managerId: z.string().optional().nullable(),
  metric: z.enum(['CALLS', 'SITE_VISITS', 'BOOKINGS', 'CONTRACTS', 'LEADS']),
  period: z.enum(['DAILY', 'WEEKLY', 'MONTHLY']),
  target: z.coerce.number().positive(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
});

type GoalDto = z.infer<typeof GoalSchema>;

@Injectable()
export class GoalsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly scope: ScopeService,
  ) {}

  async list(user: AuthUser) {
    const ids = await this.scope.visibleUserIds(user);
    const goals = await this.prisma.goal.findMany({
      where: { tenantId: user.tenantId, ...(ids ? { OR: [{ userId: { in: ids } }, { userId: null }] } : {}) },
      include: { user: { select: { id: true, fullName: true } } },
      orderBy: { createdAt: 'desc' },
    });
    return {
      items: goals.map((g) => ({
        id: g.id,
        userId: g.userId,
        userName: g.user?.fullName ?? null,
        managerId: g.managerId,
        metric: g.metric,
        period: g.period,
        target: Number(g.target),
        startDate: g.startDate,
        endDate: g.endDate,
      })),
    };
  }

  async create(dto: GoalDto, user: AuthUser, ip?: string) {
    if (dto.userId) {
      const target = await this.prisma.user.findFirst({
        where: { id: dto.userId, tenantId: user.tenantId },
      });
      if (!target) throw new BadRequestException({ code: 'INVALID_USER', message: 'User not found' });
      const ids = await this.scope.visibleUserIds(user);
      if (ids && !ids.includes(dto.userId)) {
        throw new BadRequestException({ code: 'PERMISSION_DENIED', message: 'Goal target outside your team' });
      }
    }
    const goal = await this.prisma.goal.create({
      data: {
        tenantId: user.tenantId,
        userId: dto.userId ?? null,
        managerId: dto.managerId ?? null,
        metric: dto.metric,
        period: dto.period,
        target: dto.target,
        startDate: new Date(dto.startDate),
        endDate: dto.endDate ? new Date(dto.endDate) : null,
        createdById: user.id,
      },
    });
    await this.audit.log({
      tenantId: user.tenantId, actorType: 'USER', actorId: user.id,
      action: 'goal.created', entity: 'goal', entityId: goal.id,
      after: { metric: dto.metric, target: dto.target, period: dto.period }, ip,
    });
    return goal;
  }

  async remove(id: string, user: AuthUser, ip?: string) {
    const goal = await this.prisma.goal.findFirst({ where: { id, tenantId: user.tenantId } });
    if (!goal) throw new NotFoundException({ code: 'GOAL_NOT_FOUND', message: 'Goal not found' });
    await this.prisma.goal.delete({ where: { id } });
    await this.audit.log({
      tenantId: user.tenantId, actorType: 'USER', actorId: user.id,
      action: 'goal.deleted', entity: 'goal', entityId: id, ip,
    });
    return { ok: true as const };
  }

  /** Progress vs targets for the current period window (role-scoped). */
  async progress(user: AuthUser) {
    const goals = await this.prisma.goal.findMany({
      where: { tenantId: user.tenantId },
      include: { user: { select: { id: true, fullName: true } } },
    });
    const ids = await this.scope.visibleUserIds(user);
    const now = new Date();
    const dayStart = new Date(now);
    dayStart.setHours(0, 0, 0, 0);
    const weekStart = new Date(dayStart.getTime() - ((now.getDay() + 6) % 7) * 86400000);
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

    const visibleGoals = goals.filter((g) => !g.userId || !ids || ids.includes(g.userId));

    return Promise.all(
      visibleGoals.map(async (g) => {
        const periodStart = g.period === 'DAILY' ? dayStart : g.period === 'WEEKLY' ? weekStart : monthStart;
        const scopedToUser = g.userId ? g.userId : null;
        const leadFilter = {
          tenantId: user.tenantId,
          deletedAt: null,
          createdAt: { gte: periodStart },
          ...(scopedToUser ? { assignedSalesId: scopedToUser } : {}),
        };
        let current = 0;
        switch (g.metric) {
          case 'LEADS':
            current = await this.prisma.withTenant(user.tenantId, (tx) => tx.lead.count({ where: leadFilter }));
            break;
          case 'CALLS':
            current = await this.prisma.callRecord.count({
              where: { tenantId: user.tenantId, occurredAt: { gte: periodStart }, ...(scopedToUser ? { userId: scopedToUser } : {}) },
            });
            break;
          case 'SITE_VISITS':
            current = await this.prisma.calendarEvent.count({
              where: { tenantId: user.tenantId, type: 'SITE_VISIT', startsAt: { gte: periodStart }, ...(scopedToUser ? { userId: scopedToUser } : {}) },
            });
            break;
          case 'BOOKINGS':
            current = await this.prisma.withTenant(user.tenantId, (tx) =>
              tx.lead.count({ where: { ...leadFilter, createdAt: undefined, status: 'BOOKING', updatedAt: { gte: periodStart } } }),
            );
            break;
          case 'CONTRACTS':
            current = await this.prisma.withTenant(user.tenantId, (tx) =>
              tx.lead.count({ where: { ...leadFilter, createdAt: undefined, status: 'CONTRACT', updatedAt: { gte: periodStart } } }),
            );
            break;
        }
        const target = Number(g.target);
        return {
          goalId: g.id,
          userId: g.userId,
          userName: g.user?.fullName ?? null,
          metric: g.metric,
          period: g.period,
          target,
          current,
          progressPct: target > 0 ? Math.min(100, Math.round((current / target) * 100)) : 0,
        };
      }),
    );
  }
}
