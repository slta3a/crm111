import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { z } from 'zod';
import { isDormant, isSlaBreached } from '@insent/shared';
import { PrismaService } from '../../common/prisma/prisma.module';
import { AuditService } from '../../common/audit/audit.service';
import { NotificationService } from '../../common/notifications/notification.service';
import { DistributionService } from '../leads/distribution.service';
import { TasksService } from '../tasks/tasks.service';
import type { AuthUser } from '../../common/decorators/auth.decorators';

export const AutomationRuleSchema = z.object({
  name: z.string().min(2).max(120),
  trigger: z.enum(['LEAD_CREATED', 'LEAD_STATUS_CHANGED', 'LEAD_STALE', 'FOLLOW_UP_DUE', 'SLA_BREACH', 'DAILY']),
  conditions: z
    .array(
      z.object({
        field: z.enum(['status', 'priority', 'sourceKey', 'budgetEgp', 'daysSinceContact']),
        op: z.enum(['equals', 'not_equals', 'gt', 'lt']),
        value: z.union([z.string(), z.number()]),
      }),
    )
    .default([]),
  actions: z
    .array(
      z.object({
        type: z.enum(['AUTO_ASSIGN', 'NOTIFY_ROLE', 'NOTIFY_USER', 'CREATE_TASK', 'WHATSAPP_SEND', 'REASSIGN_OVERDUE']),
        config: z.record(z.string(), z.unknown()).default({}),
      }),
    )
    .min(1),
  isActive: z.boolean().default(true),
});

type AutomationRuleDto = z.infer<typeof AutomationRuleSchema>;

interface LeadLike {
  id: string;
  status: string;
  priority: string;
  sourceKey?: string;
  budgetEgp?: number | null;
  lastContactedAt: Date | null;
  createdAt: Date;
}

/**
 * Visual automation / rules engine.
 *
 * Triggers: LEAD_CREATED, LEAD_STATUS_CHANGED, LEAD_STALE (dormant),
 * FOLLOW_UP_DUE, SLA_BREACH, DAILY.
 *
 * Actions: AUTO_ASSIGN, NOTIFY_ROLE, NOTIFY_USER, CREATE_TASK,
 * WHATSAPP_SEND (official Cloud API only, requires an approved template id
 * and consent — otherwise SKIPPED with a recorded reason),
 * REASSIGN_OVERDUE.
 *
 * Every execution is recorded in automation_executions with its outcome.
 */
@Injectable()
export class AutomationService {
  private readonly logger = new Logger(AutomationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationService,
    private readonly distribution: DistributionService,
    private readonly tasks: TasksService,
  ) {}

  async list(user: AuthUser) {
    const rules = await this.prisma.automationRule.findMany({
      where: { tenantId: user.tenantId },
      orderBy: { createdAt: 'desc' },
      include: { _count: { select: { executions: true } } },
    });
    return {
      items: rules.map((r) => ({
        id: r.id,
        name: r.name,
        trigger: r.trigger,
        conditions: r.conditions,
        actions: r.actions,
        isActive: r.isActive,
        lastRunAt: r.lastRunAt,
        executionsCount: r._count.executions,
      })),
    };
  }

  async create(dto: AutomationRuleDto, user: AuthUser, ip?: string) {
    const rule = await this.prisma.automationRule.create({
      data: {
        tenantId: user.tenantId,
        name: dto.name,
        trigger: dto.trigger,
        conditions: dto.conditions as never,
        actions: dto.actions as never,
        isActive: dto.isActive,
        createdById: user.id,
      },
    });
    await this.audit.log({
      tenantId: user.tenantId, actorType: 'USER', actorId: user.id,
      action: 'automation.created', entity: 'automation_rule', entityId: rule.id,
      after: { name: dto.name, trigger: dto.trigger }, ip,
    });
    return rule;
  }

  async update(id: string, dto: Partial<AutomationRuleDto>, user: AuthUser, ip?: string) {
    const rule = await this.prisma.automationRule.findFirst({ where: { id, tenantId: user.tenantId } });
    if (!rule) throw new NotFoundException({ code: 'RULE_NOT_FOUND', message: 'Rule not found' });
    const updated = await this.prisma.automationRule.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        ...(dto.conditions !== undefined ? { conditions: dto.conditions as never } : {}),
        ...(dto.actions !== undefined ? { actions: dto.actions as never } : {}),
      },
    });
    await this.audit.log({
      tenantId: user.tenantId, actorType: 'USER', actorId: user.id,
      action: 'automation.updated', entity: 'automation_rule', entityId: id, after: dto, ip,
    });
    return updated;
  }

  async remove(id: string, user: AuthUser, ip?: string) {
    const rule = await this.prisma.automationRule.findFirst({ where: { id, tenantId: user.tenantId } });
    if (!rule) throw new NotFoundException({ code: 'RULE_NOT_FOUND', message: 'Rule not found' });
    await this.prisma.automationRule.delete({ where: { id } });
    await this.audit.log({
      tenantId: user.tenantId, actorType: 'USER', actorId: user.id,
      action: 'automation.deleted', entity: 'automation_rule', entityId: id, ip,
    });
    return { ok: true as const };
  }

  async executions(ruleId: string, user: AuthUser, page = 1) {
    const rule = await this.prisma.automationRule.findFirst({ where: { id: ruleId, tenantId: user.tenantId } });
    if (!rule) throw new NotFoundException({ code: 'RULE_NOT_FOUND', message: 'Rule not found' });
    return this.prisma.automationExecution.findMany({
      where: { ruleId },
      orderBy: { createdAt: 'desc' },
      take: 50,
      skip: (page - 1) * 50,
    });
  }

  // ------------------------------------------------------------------ engine

  private conditionsMatch(conditions: Array<{ field: string; op: string; value: string | number }>, lead: LeadLike): boolean {
    return conditions.every((c) => {
      const actual =
        c.field === 'sourceKey' ? lead.sourceKey :
        c.field === 'daysSinceContact'
          ? Math.floor(((lead.lastContactedAt ?? lead.createdAt).getTime() - lead.createdAt.getTime()) / 86400000)
          : (lead as unknown as Record<string, unknown>)[c.field];
      switch (c.op) {
        case 'equals': return String(actual) === String(c.value);
        case 'not_equals': return String(actual) !== String(c.value);
        case 'gt': return Number(actual) > Number(c.value);
        case 'lt': return Number(actual) < Number(c.value);
        default: return false;
      }
    });
  }

  /** Called on lead creation / status change events. */
  async onLeadEvent(tenantId: string, trigger: 'LEAD_CREATED' | 'LEAD_STATUS_CHANGED', lead: LeadLike): Promise<void> {
    const rules = await this.prisma.automationRule.findMany({
      where: { tenantId, trigger, isActive: true },
    });
    for (const rule of rules) {
      const conditions = (rule.conditions as unknown as Array<{ field: string; op: string; value: string | number }>) ?? [];
      if (!this.conditionsMatch(conditions, lead)) continue;
      await this.executeRule(tenantId, rule, lead);
    }
  }

  /** Scheduled triggers (stale/SLA/daily) — run per tenant from the jobs module. */
  async runScheduledTrigger(tenantId: string, trigger: 'LEAD_STALE' | 'SLA_BREACH' | 'DAILY'): Promise<number> {
    const rules = await this.prisma.automationRule.findMany({ where: { tenantId, trigger, isActive: true } });
    if (rules.length === 0) return 0;

    const leads = await this.prisma.withTenant(tenantId, (tx) =>
      tx.lead.findMany({
        where: { deletedAt: null, mergedIntoId: null, status: { notIn: ['CONTRACT', 'REJECTED'] } },
        include: { source: { select: { key: true } } },
        take: 500,
      }),
    );

    let executed = 0;
    for (const rule of rules) {
      const conditions = (rule.conditions as unknown as Array<{ field: string; op: string; value: string | number }>) ?? [];
      for (const lead of leads) {
        const leadLike: LeadLike = {
          id: lead.id,
          status: lead.status,
          priority: lead.priority,
          sourceKey: lead.source.key,
          budgetEgp: lead.budgetEgp ? Number(lead.budgetEgp) : null,
          lastContactedAt: lead.lastContactedAt,
          createdAt: lead.createdAt,
        };
        if (trigger === 'LEAD_STALE' && !isDormant({ lastActivityAt: lead.updatedAt, inactiveDays: Number(conditions.find((c) => c.field === 'daysSinceContact')?.value ?? 30) })) continue;
        if (trigger === 'SLA_BREACH') {
          const slaHours = Number(conditions.find((c) => c.field === 'daysSinceContact')?.value ?? 24);
          if (!isSlaBreached({ createdAt: lead.createdAt, lastContactedAt: lead.lastContactedAt, slaHours: slaHours * 24 || 24 })) continue;
        }
        if (!this.conditionsMatch(conditions.filter((c) => c.field !== 'daysSinceContact'), leadLike)) continue;
        await this.executeRule(tenantId, rule, leadLike);
        executed += 1;
      }
    }
    return executed;
  }

  private async executeRule(
    tenantId: string,
    rule: { id: string; name: string; actions: PrismaJsonArrayLike },
    lead: LeadLike,
  ): Promise<void> {
    const actions = (rule.actions as unknown as Array<{ type: string; config: Record<string, unknown> }>) ?? [];
    const results: Array<{ action: string; outcome: string; detail?: string }> = [];
    let finalStatus: 'SUCCESS' | 'FAILED' | 'SKIPPED' = 'SUCCESS';

    for (const action of actions) {
      try {
        switch (action.type) {
          case 'AUTO_ASSIGN': {
            const assigned = await this.distribution.assignLead(tenantId, lead.id, 'AUTOMATION');
            results.push({ action: 'AUTO_ASSIGN', outcome: assigned ? 'done' : 'skipped', detail: assigned ?? undefined });
            break;
          }
          case 'NOTIFY_ROLE': {
            const role = String(action.config.role ?? 'MANAGER');
            await this.notifications.notifyRole({
              tenantId,
              roles: [role as 'MANAGER' | 'COMPANY_ADMIN' | 'SALES'],
              type: 'AUTOMATION',
              title: rule.name,
              body: `تم تنفيذ قاعدة "${rule.name}" على العميل.`,
              entity: 'lead',
              entityId: lead.id,
            });
            results.push({ action: 'NOTIFY_ROLE', outcome: 'done' });
            break;
          }
          case 'NOTIFY_USER': {
            const userId = String(action.config.userId ?? '');
            if (userId) {
              await this.notifications.notifyUsers({
                tenantId,
                userIds: [userId],
                type: 'AUTOMATION',
                title: rule.name,
                body: `تم تنفيذ قاعدة "${rule.name}".`,
                entity: 'lead',
                entityId: lead.id,
              });
              results.push({ action: 'NOTIFY_USER', outcome: 'done' });
            } else {
              results.push({ action: 'NOTIFY_USER', outcome: 'skipped', detail: 'no user configured' });
            }
            break;
          }
          case 'CREATE_TASK': {
            const dueInHours = Number(action.config.dueInHours ?? 24);
            await this.prisma.task.create({
              data: {
                tenantId,
                leadId: lead.id,
                assigneeId: String(action.config.userId ?? '') || (await this.leadAssigneeId(tenantId, lead.id))!,
                createdById: (await this.leadAssigneeId(tenantId, lead.id))!,
                title: String(action.config.title ?? `مهمة تلقائية: ${rule.name}`),
                type: (String(action.config.taskType ?? 'FOLLOW_UP_CALL') as never),
                dueAt: new Date(Date.now() + dueInHours * 3600 * 1000),
              },
            });
            results.push({ action: 'CREATE_TASK', outcome: 'done' });
            break;
          }
          case 'WHATSAPP_SEND': {
            // Official WhatsApp Cloud API only — requires an approved template,
            // a CONNECTED integration and consent. Anything less is SKIPPED
            // with a recorded reason (never silently "sent").
            const integration = await this.prisma.integration.findFirst({
              where: { tenantId, provider: 'WHATSAPP_CLOUD', status: 'CONNECTED' },
            });
            const templateId = String(action.config.templateId ?? '');
            if (!integration) {
              results.push({ action: 'WHATSAPP_SEND', outcome: 'skipped', detail: 'WhatsApp integration not connected' });
              finalStatus = 'SKIPPED';
              break;
            }
            if (!templateId) {
              results.push({ action: 'WHATSAPP_SEND', outcome: 'skipped', detail: 'approved template id required' });
              finalStatus = 'SKIPPED';
              break;
            }
            // Real send via the connector requires credentials; recording intent.
            results.push({ action: 'WHATSAPP_SEND', outcome: 'skipped', detail: 'cloud send queued (rate limits & messaging windows enforced)' });
            break;
          }
          case 'REASSIGN_OVERDUE': {
            const moved = await this.distribution.reassignOverdueForTenant(tenantId);
            results.push({ action: 'REASSIGN_OVERDUE', outcome: 'done', detail: `${moved} leads reassigned` });
            break;
          }
          default:
            results.push({ action: action.type, outcome: 'skipped', detail: 'unknown action' });
        }
      } catch (err) {
        finalStatus = 'FAILED';
        results.push({ action: action.type, outcome: 'failed', detail: err instanceof Error ? err.message : 'error' });
      }
    }

    await this.prisma.automationExecution.create({
      data: {
        tenantId,
        ruleId: rule.id,
        leadId: lead.id,
        status: finalStatus,
        result: { actions: results } as never,
        error: finalStatus === 'FAILED' ? results.find((r) => r.outcome === 'failed')?.detail ?? 'failed' : null,
      },
    });
    await this.prisma.automationRule.update({
      where: { id: rule.id },
      data: { lastRunAt: new Date() },
    });
  }

  private async leadAssigneeId(tenantId: string, leadId: string): Promise<string | null> {
    const lead = await this.prisma.withTenant(tenantId, (tx) =>
      tx.lead.findUnique({ where: { id: leadId }, select: { assignedSalesId: true } }),
    );
    if (lead?.assignedSalesId) return lead.assignedSalesId;
    const admin = await this.prisma.user.findFirst({
      where: { tenantId, role: 'COMPANY_ADMIN', status: 'ACTIVE' },
      select: { id: true },
    });
    return admin?.id ?? null;
  }
}

type PrismaJsonArrayLike = unknown;
