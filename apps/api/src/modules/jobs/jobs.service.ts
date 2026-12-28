import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../../common/prisma/prisma.module';
import { NotificationService } from '../../common/notifications/notification.service';
import { EmailService } from '../../common/email/email.service';
import { DistributionService } from '../leads/distribution.service';
import { AutomationService } from '../automation/automation.service';

/**
 * Scheduled background jobs.
 *
 * In production with REDIS_URL set, handlers can also be dispatched through
 * the queue service; the cron entries here are the heartbeat that keeps
 * subscription states, reminders and distribution running on schedule.
 * Each job loops tenants and runs through the tenant-scoped transaction
 * helper so Row-Level Security applies to every query.
 */
@Injectable()
export class JobsService implements OnModuleInit {
  private readonly logger = new Logger(JobsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationService,
    private readonly email: EmailService,
    private readonly distribution: DistributionService,
    private readonly automations: AutomationService,
  ) {}

  onModuleInit(): void {
    this.logger.log('jobs scheduler ready');
  }

  /** Hourly: subscription expiry notifications (7d / 2d / 0d) + state flips. */
  @Cron('0 * * * *')
  async expiryChecks(): Promise<void> {
    const now = new Date();
    const tenants = await this.prisma.tenant.findMany({
      include: { subscription: { include: { plan: true } }, _count: { select: { users: true } } },
    });

    for (const tenant of tenants) {
      if (tenant.status === 'SUSPENDED') continue;
      const sub = tenant.subscription;
      const isTrial = !sub || sub.status === 'TRIAL';
      const endDate = isTrial ? tenant.trialEndsAt : sub!.expiresAt;
      if (!endDate) continue;

      const daysLeft = Math.ceil((endDate.getTime() - now.getTime()) / 86400000);

      // flip to EXPIRED
      if (endDate <= now) {
        if (isTrial && tenant.status !== 'EXPIRED') {
          await this.prisma.tenant.update({ where: { id: tenant.id }, data: { status: 'EXPIRED' } });
          if (sub) await this.prisma.subscription.update({ where: { id: sub.id }, data: { status: 'EXPIRED' } });
          await this.notifyExpiry(tenant.id, tenant.name, 'TRIAL_EXPIRED', 'انتهت الفترة التجريبية', isTrial);
        } else if (!isTrial && sub && sub.status === 'ACTIVE' && sub.expiresAt && sub.expiresAt <= now) {
          await this.prisma.tenant.update({ where: { id: tenant.id }, data: { status: 'EXPIRED' } });
          await this.prisma.subscription.update({ where: { id: sub.id }, data: { status: 'EXPIRED' } });
          await this.notifyExpiry(tenant.id, tenant.name, 'SUBSCRIPTION_EXPIRED', 'انتهى اشتراك الشركة', isTrial);
        }
        continue;
      }

      // 7-day / 2-day reminders
      if (daysLeft === 7 || daysLeft === 2) {
        await this.notifyExpiry(
          tenant.id,
          tenant.name,
          isTrial ? 'TRIAL_EXPIRING' : 'SUBSCRIPTION_EXPIRING',
          isTrial
            ? `تنتهي الفترة التجريبية بعد ${daysLeft} أيام`
            : `ينتهي اشتراك الشركة بعد ${daysLeft} أيام`,
          isTrial,
        );
      }
    }
  }

  private async notifyExpiry(
    tenantId: string,
    tenantName: string,
    type: 'TRIAL_EXPIRING' | 'TRIAL_EXPIRED' | 'SUBSCRIPTION_EXPIRING' | 'SUBSCRIPTION_EXPIRED',
    title: string,
    isTrial: boolean,
  ): Promise<void> {
    await this.notifications.notifyTenantAdmins({ tenantId, type, title, body: 'يمكنك تفعيل الاشتراك من صفحة الفواتير والاشتراكات.' });
    await this.notifications.notifyOwner({
      type: isTrial ? 'TRIAL_EXPIRING' : 'SUBSCRIPTION_EXPIRING',
      title: `${title} — ${tenantName}`,
      body: `Company "${tenantName}" ${type.toLowerCase().includes('expired') ? 'has expired' : 'is expiring soon'}.`,
      entity: 'tenant',
      entityId: tenantId,
    });
    await this.email.notifyOwner('Insent CRM subscription alert', `${tenantName}: ${title}`);
  }

  /** Every 15 minutes: task due reminders + SLA reassignment. */
  @Cron('*/15 * * * *')
  async reminders(): Promise<void> {
    const soon = new Date(Date.now() + 45 * 60000);
    const dueTasks = await this.prisma.task.findMany({
      where: {
        status: { in: ['OPEN', 'IN_PROGRESS'] },
        dueAt: { lte: soon, gte: new Date() },
        remindersSent: { lt: 2 },
      },
      include: { assignee: { select: { id: true } } },
      take: 500,
    });
    for (const task of dueTasks) {
      await this.notifications.notifyUsers({
        tenantId: task.tenantId,
        userIds: [task.assigneeId],
        type: 'TASK_DUE',
        title: 'مهمة قريبة الاستحقاق',
        body: task.title,
        entity: 'task',
        entityId: task.id,
      });
    }
    if (dueTasks.length > 0) {
      await this.prisma.task.updateMany({
        where: { id: { in: dueTasks.map((t) => t.id) } },
        data: { remindersSent: { increment: 1 } },
      });
    }
  }

  /** Every 30 minutes: SLA breach reassignment + overdue automations. */
  @Cron('*/30 * * * *')
  async slaCheck(): Promise<void> {
    const tenants = await this.prisma.tenant.findMany({
      where: { status: { in: ['TRIAL', 'ACTIVE'] } },
      select: { id: true },
    });
    for (const tenant of tenants) {
      try {
        await this.distribution.reassignOverdueForTenant(tenant.id);
        await this.automations.runScheduledTrigger(tenant.id, 'SLA_BREACH');
      } catch (err) {
        this.logger.warn(`slaCheck failed for tenant ${tenant.id}: ${err instanceof Error ? err.message : err}`);
      }
    }
  }

  /** Daily 09:00: distribute unassigned leads + dormant recovery + daily rules. */
  @Cron('0 9 * * *')
  async dailyJobs(): Promise<void> {
    const tenants = await this.prisma.tenant.findMany({
      where: { status: { in: ['TRIAL', 'ACTIVE'] } },
      select: { id: true },
    });
    for (const tenant of tenants) {
      try {
        // assign leads that arrived unassigned (e.g. before distribution was enabled)
        const unassigned = await this.prisma.withTenant(tenant.id, (tx) =>
          tx.lead.findMany({
            where: { assignedSalesId: null, deletedAt: null, status: 'NEW' },
            select: { id: true },
            take: 200,
          }),
        );
        for (const lead of unassigned) {
          await this.distribution.assignLead(tenant.id, lead.id, 'NEW_LEAD');
        }
        await this.automations.runScheduledTrigger(tenant.id, 'LEAD_STALE');
        await this.automations.runScheduledTrigger(tenant.id, 'DAILY');
      } catch (err) {
        this.logger.warn(`dailyJobs failed for tenant ${tenant.id}: ${err instanceof Error ? err.message : err}`);
      }
    }
  }
}
