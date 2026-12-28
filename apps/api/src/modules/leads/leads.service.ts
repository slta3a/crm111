import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma, Lead } from '@prisma/client';
import {
  canTransition,
  hasPermission,
  maskPhone,
  normalizeEgyptianPhone,
  type LeadStatus,
  type Permission,
} from '@insent/shared';
import { PrismaService } from '../../common/prisma/prisma.module';
import { AuditService } from '../../common/audit/audit.service';
import { NotificationService } from '../../common/notifications/notification.service';
import { ScopeService } from '../../common/guards/scope.service';
import type { AuthUser } from '../../common/decorators/auth.decorators';
import type {
  BulkLeadSchema, CreateLeadSchema, LeadQuerySchema, MergeLeadsSchema, UpdateLeadSchema,
} from '../dto';
import type { z } from 'zod';

type CreateLeadDto = z.infer<typeof CreateLeadSchema>;
type UpdateLeadDto = z.infer<typeof UpdateLeadSchema>;
type LeadQueryDto = z.infer<typeof LeadQuerySchema>;
type BulkLeadDto = z.infer<typeof BulkLeadSchema>;
type MergeLeadsDto = z.infer<typeof MergeLeadsSchema>;

export interface LeadDtoOut {
  id: string;
  fullName: string;
  phone: string;
  phoneMasked: boolean;
  email: string | null;
  status: LeadStatus;
  priority: string;
  sourceId: string;
  sourceName: string | null;
  campaignId: string | null;
  projectId: string | null;
  projectName: string | null;
  assignedSalesId: string | null;
  assignedSalesName: string | null;
  assignedManagerId: string | null;
  budgetEgp: number | null;
  preferredLocation: string | null;
  preferredUnitType: string | null;
  lastContactedAt: Date | null;
  nextFollowUpAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  [key: string]: unknown; // allows extra computed counts
}

@Injectable()
export class LeadsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationService,
    private readonly scope: ScopeService,
  ) {}

  // ------------------------------------------------------------ serialization

  /**
   * Phone masking happens SERVER-SIDE in the response payload: roles without
   * `leads.view.full_phone` never receive raw numbers — there is no hidden
   * field to unmask in devtools or in API responses.
   */
  private toDto(lead: Lead & Record<string, unknown>, role: AuthUser['role']): LeadDtoOut {
    const canSeePhone = hasPermission(role, 'leads.view.full_phone' as Permission);
    return {
      id: lead.id,
      fullName: lead.fullName,
      phone: canSeePhone ? (lead as { normalizedPhone: string }).normalizedPhone ?? (lead as Lead).rawPhone : maskPhone(lead.normalizedPhone),
      phoneMasked: !canSeePhone,
      email: lead.email ?? null,
      status: lead.status,
      priority: lead.priority,
      sourceId: lead.sourceId,
      sourceName: (lead as { source?: { nameAr: string } }).source?.nameAr ?? null,
      campaignId: lead.campaignId ?? null,
      projectId: lead.projectId ?? null,
      projectName: (lead as { project?: { name: string } }).project?.name ?? null,
      assignedSalesId: lead.assignedSalesId ?? null,
      assignedSalesName: (lead as { assignedSales?: { fullName: string } }).assignedSales?.fullName ?? null,
      assignedManagerId: lead.assignedManagerId ?? null,
      budgetEgp: lead.budgetEgp ? Number(lead.budgetEgp) : null,
      preferredLocation: lead.preferredLocation ?? null,
      preferredUnitType: lead.preferredUnitType ?? null,
      lastContactedAt: lead.lastContactedAt ?? null,
      nextFollowUpAt: lead.nextFollowUpAt ?? null,
      createdAt: lead.createdAt,
      updatedAt: lead.updatedAt,
    };
  }

  private baseInclude = {
    source: { select: { nameAr: true, nameEn: true, key: true } },
    project: { select: { name: true } },
    assignedSales: { select: { fullName: true } },
  } satisfies Prisma.LeadInclude;

  // ------------------------------------------------------------------ list

  async list(query: LeadQueryDto, user: AuthUser) {
    const scopeWhere = await this.scope.leadScope(user);
    const where: Prisma.LeadWhereInput = {
      ...scopeWhere,
      deletedAt: null,
      ...(query.status ? { status: query.status } : {}),
      ...(query.priority ? { priority: query.priority } : {}),
      ...(query.sourceId ? { sourceId: query.sourceId } : {}),
      ...(query.projectId ? { projectId: query.projectId } : {}),
      ...(query.assignedTo ? { assignedSalesId: query.assignedTo } : {}),
      ...(query.unassigned === 'true' ? { assignedSalesId: null } : {}),
      ...(query.from || query.to
        ? {
            createdAt: {
              ...(query.from ? { gte: new Date(query.from) } : {}),
              ...(query.to ? { lte: new Date(`${query.to.slice(0, 10)}T23:59:59Z`) } : {}),
            },
          }
        : {}),
      ...(query.overdue === 'true'
        ? { nextFollowUpAt: { lt: new Date() }, status: { in: ['FOLLOW_UP', 'SITE_VISIT'] } }
        : {}),
      ...(query.q
        ? {
            OR: [
              { fullName: { contains: query.q, mode: 'insensitive' } },
              { email: { contains: query.q, mode: 'insensitive' } },
              { normalizedPhone: { contains: normalizeEgyptianPhone(query.q) ?? query.q } },
            ],
          }
        : {}),
    };

    const orderBy: Record<string, 'asc' | 'desc'> =
      query.sort === 'createdAt_asc' ? { createdAt: 'asc' }
      : query.sort === 'nextFollowUpAt_asc' ? { nextFollowUpAt: 'asc' }
      : query.sort === 'priority_desc' ? { priority: 'desc' }
      : query.sort === 'lastContactedAt_desc' ? { lastContactedAt: 'desc' }
      : { createdAt: 'desc' };

    // RLS: leads is a jewel table — query inside the tenant-scoped transaction.
    const { items, total } = await this.prisma.withTenant(user.tenantId, async (tx) => {
      const [rows, count] = await Promise.all([
        tx.lead.findMany({
          where,
          include: this.baseInclude,
          orderBy,
          skip: (query.page - 1) * query.pageSize,
          take: query.pageSize,
        }),
        tx.lead.count({ where }),
      ]);
      return { items: rows, total: count };
    });

    return {
      items: items.map((l) => this.toDto(l, user.role)),
      total,
      page: query.page,
      pageSize: query.pageSize,
      pageCount: Math.ceil(total / query.pageSize),
    };
  }

  /** The tenant's active lead sources (for campaign forms and filters). */
  async sources(user: AuthUser) {
    const rows = await this.prisma.leadSource.findMany({
      where: { tenantId: user.tenantId, isActive: true },
      orderBy: { createdAt: 'asc' },
      select: { id: true, key: true, nameAr: true, nameEn: true },
    });
    return { items: rows };
  }

  /** Kanban view: all statuses × light cards (no pagination). */
  async kanban(user: AuthUser) {
    const scopeWhere = await this.scope.leadScope(user);
    const leads = await this.prisma.withTenant(user.tenantId, (tx) =>
      tx.lead.findMany({
        where: { ...scopeWhere, deletedAt: null },
        include: this.baseInclude,
        orderBy: { updatedAt: 'desc' },
        take: 500,
      }),
    );
    const columns: Record<LeadStatus, LeadDtoOut[]> = {
      NEW: [], CONTACTED: [], QUALIFIED: [], UNQUALIFIED: [], FOLLOW_UP: [],
      SITE_VISIT: [], BOOKING: [], CONTRACT: [], REJECTED: [],
    };
    for (const lead of leads) columns[lead.status].push(this.toDto(lead, user.role));
    return { columns };
  }

  // ---------------------------------------------------------------- detail

  async detail(id: string, user: AuthUser) {
    const lead = await this.prisma.withTenant(user.tenantId, (tx) =>
      tx.lead.findFirst({
        where: { id, deletedAt: null },
        include: {
          ...this.baseInclude,
          assignedManager: { select: { fullName: true } },
          notes: { orderBy: { createdAt: 'desc' }, take: 100, include: { user: { select: { fullName: true } } } },
          activities: { orderBy: { createdAt: 'desc' }, take: 100 },
          tasks: { orderBy: { dueAt: 'asc' }, take: 50 },
          callRecords: { orderBy: { occurredAt: 'desc' }, take: 20 },
        },
      }),
    );
    if (!lead) throw new NotFoundException({ code: 'LEAD_NOT_FOUND', message: 'Lead not found' });

    const allowed = await this.scope.canAccessLeadOf(user, lead.assignedSalesId);
    if (!allowed) throw new NotFoundException({ code: 'LEAD_NOT_FOUND', message: 'Lead not found' });
    // sales can access their own leads even if unassigned? unassigned leads are visible to admins/managers only in list scope.

    await this.prisma.withTenant(user.tenantId, (tx) =>
      tx.leadActivity.create({
        data: { tenantId: user.tenantId, leadId: id, userId: user.id, type: 'VIEWED' },
      }),
    ).catch(() => undefined);

    const dto = this.toDto(lead, user.role);
    return {
      ...dto,
      notes: lead.notes.map((n) => ({
        id: n.id, body: n.body, author: n.user?.fullName ?? '—', createdAt: n.createdAt,
      })),
      activities: lead.activities.map((a) => ({
        id: a.id, type: a.type, before: a.before, after: a.after, createdAt: a.createdAt, userId: a.userId,
      })),
      tasks: lead.tasks.map((t) => ({
        id: t.id, title: t.title, type: t.type, status: t.status, priority: t.priority, dueAt: t.dueAt,
      })),
      calls: lead.callRecords.map((c) => ({
        id: c.id, durationSec: c.durationSec, outcome: c.outcome, occurredAt: c.occurredAt, consentObtained: c.consentObtained,
      })),
    };
  }

  // ---------------------------------------------------------------- create

  async create(dto: CreateLeadDto, user: AuthUser, ip?: string) {
    const normalized = normalizeEgyptianPhone(dto.phone);
    if (!normalized) {
      throw new BadRequestException({
        code: 'INVALID_PHONE',
        message: 'رقم الهاتف غير صالح — أدخل رقم محمول مصري صحيح / Invalid Egyptian mobile number',
      });
    }

    const source = await this.prisma.leadSource.findFirst({
      where: { tenantId: user.tenantId, OR: [{ key: dto.sourceKey }, { nameEn: dto.sourceKey }] },
    });
    if (!source) throw new BadRequestException({ code: 'INVALID_SOURCE', message: 'Unknown lead source' });

    // duplicate detection on create
    const duplicate = await this.prisma.withTenant(user.tenantId, (tx) =>
      tx.lead.findFirst({ where: { normalizedPhone: normalized, deletedAt: null, mergedIntoId: null } }),
    );
    if (duplicate && !('allowDuplicate' in dto && dto.allowDuplicate)) {
      throw new HttpException(
        {
          code: 'DUPLICATE_LEAD',
          message: 'A lead with this phone number already exists.',
          details: { existingLeadId: duplicate.id, existingName: duplicate.fullName },
        },
        409,
      );
    }

    let assignedManagerId: string | null = null;
    if (dto.assignedSalesId) {
      assignedManagerId = await this.assertValidAssignee(user, dto.assignedSalesId);
    }

    const lead = await this.prisma.withTenant(user.tenantId, (tx) =>
      tx.lead.create({
        data: {
          tenantId: user.tenantId,
          fullName: dto.fullName,
          rawPhone: dto.phone,
          normalizedPhone: normalized,
          email: dto.email ?? null,
          budgetEgp: dto.budgetEgp ?? null,
          preferredLocation: dto.preferredLocation ?? null,
          preferredUnitType: dto.preferredUnitType ?? null,
          projectId: dto.projectId ?? null,
          sourceId: source.id,
          campaignId: dto.campaignId ?? null,
          assignedSalesId: dto.assignedSalesId ?? null,
          assignedManagerId,
          status: dto.status ?? 'NEW',
          priority: dto.priority,
          createdById: user.id,
        },
      }),
    );

    await this.prisma.withTenant(user.tenantId, (tx) =>
      tx.leadActivity.create({
        data: { tenantId: user.tenantId, leadId: lead.id, userId: user.id, type: 'CREATED', after: { status: lead.status }, ip },
      }),
    );

    if (dto.notes) {
      await this.prisma.withTenant(user.tenantId, (tx) =>
        tx.leadNote.create({ data: { tenantId: user.tenantId, leadId: lead.id, userId: user.id, body: dto.notes! } }),
      );
    }

    if (dto.assignedSalesId) {
      await this.recordAssignment(user.tenantId, lead.id, null, dto.assignedSalesId, user.id, 'initial assignment');
    }

    await this.audit.log({
      tenantId: user.tenantId, actorType: 'USER', actorId: user.id,
      action: 'lead.created', entity: 'lead', entityId: lead.id,
      after: { fullName: lead.fullName, status: lead.status, sourceId: source.id }, ip,
    });

    return this.toDto(lead, user.role);
  }

  // ---------------------------------------------------------------- update

  async update(id: string, dto: UpdateLeadDto, user: AuthUser, ip?: string) {
    const existing = await this.getScopedLeadOrThrow(id, user);

    if (dto.status && dto.status !== existing.status) {
      if (!canTransition(existing.status, dto.status)) {
        throw new BadRequestException({
          code: 'INVALID_TRANSITION',
          message: `Cannot move a lead from ${existing.status} to ${dto.status}`,
        });
      }
    }

    const data: Prisma.LeadUpdateInput = {};
    if (dto.fullName !== undefined) data.fullName = dto.fullName;
    if (dto.email !== undefined) data.email = dto.email ?? null;
    if (dto.budgetEgp !== undefined) data.budgetEgp = dto.budgetEgp ?? null;
    if (dto.preferredLocation !== undefined) data.preferredLocation = dto.preferredLocation ?? null;
    if (dto.preferredUnitType !== undefined) data.preferredUnitType = dto.preferredUnitType ?? null;
    if (dto.priority !== undefined) data.priority = dto.priority;
    if (dto.lostReason !== undefined) data.lostReason = dto.lostReason ?? null;
    if (dto.nextFollowUpAt !== undefined) data.nextFollowUpAt = dto.nextFollowUpAt ? new Date(dto.nextFollowUpAt) : null;
    if (dto.projectId !== undefined) data.project = dto.projectId ? { connect: { id: dto.projectId } } : { disconnect: true };
    if (dto.campaignId !== undefined) data.campaign = dto.campaignId ? { connect: { id: dto.campaignId } } : { disconnect: true };
    if (dto.status !== undefined) {
      data.status = dto.status;
      if (dto.status === 'CONTACTED' && !existing.lastContactedAt) data.firstResponseAt = new Date();
      data.lastContactedAt = ['CONTACTED', 'QUALIFIED', 'SITE_VISIT', 'BOOKING', 'CONTRACT', 'REJECTED', 'UNQUALIFIED'].includes(dto.status)
        ? new Date()
        : undefined;
    }

    const updated = await this.prisma.withTenant(user.tenantId, (tx) =>
      tx.lead.update({ where: { id }, data }),
    );

    if (dto.status && dto.status !== existing.status) {
      await this.prisma.withTenant(user.tenantId, (tx) =>
        tx.leadActivity.create({
          data: {
            tenantId: user.tenantId, leadId: id, userId: user.id, type: 'STATUS_CHANGED',
            before: { status: existing.status }, after: { status: dto.status }, ip,
          },
        }),
      );
    } else {
      await this.prisma.withTenant(user.tenantId, (tx) =>
        tx.leadActivity.create({
          data: { tenantId: user.tenantId, leadId: id, userId: user.id, type: 'UPDATED', after: dto, ip },
        }),
      );
    }

    await this.audit.log({
      tenantId: user.tenantId, actorType: 'USER', actorId: user.id,
      action: 'lead.updated', entity: 'lead', entityId: id,
      before: { status: existing.status, priority: existing.priority },
      after: dto, ip,
    });

    return this.toDto(updated, user.role);
  }

  // -------------------------------------------------------------- assignment

  async assign(id: string, userId: string, reason: string | undefined, user: AuthUser, ip?: string) {
    const lead = await this.getScopedLeadOrThrow(id, user);
    const managerId = await this.assertValidAssignee(user, userId);

    await this.prisma.withTenant(user.tenantId, (tx) =>
      tx.lead.update({
        where: { id },
        data: {
          assignedSalesId: userId,
          assignedManagerId: managerId,
          ...(lead.status === 'NEW' ? { status: 'NEW' } : {}),
        },
      }),
    );
    await this.recordAssignment(user.tenantId, id, lead.assignedSalesId, userId, user.id, reason ?? 'manual assignment');
    await this.audit.log({
      tenantId: user.tenantId, actorType: 'USER', actorId: user.id,
      action: lead.assignedSalesId ? 'lead.reassigned' : 'lead.assigned',
      entity: 'lead', entityId: id,
      before: { assignedSalesId: lead.assignedSalesId },
      after: { assignedSalesId: userId, reason }, ip,
    });
    await this.notifications.notifyUsers({
      tenantId: user.tenantId,
      userIds: [userId],
      type: 'LEAD_ASSIGNED',
      title: 'تم إسناد عميل جديد لك',
      body: `تم إسناد العميل ${lead.fullName} إليك${reason ? ` — ${reason}` : ''}.`,
      entity: 'lead',
      entityId: id,
    });
    return { ok: true as const };
  }

  async bulk(dto: BulkLeadDto, user: AuthUser, ip?: string) {
    const results: { id: string; ok: boolean; error?: string }[] = [];
    for (const id of dto.ids) {
      try {
        if (dto.action === 'assign') {
          await this.assign(id, dto.userId!, dto.reason, user, ip);
        } else if (dto.action === 'status') {
          await this.update(id, { status: dto.status! }, user, ip);
        } else if (dto.action === 'delete') {
          await this.remove(id, user, ip);
        }
        results.push({ id, ok: true });
      } catch (err) {
        results.push({ id, ok: false, error: err instanceof Error ? err.message : 'failed' });
      }
    }
    return { results, succeeded: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok).length };
  }

  // ------------------------------------------------------------------ notes

  async addNote(id: string, body: string, user: AuthUser, ip?: string) {
    await this.getScopedLeadOrThrow(id, user);
    const note = await this.prisma.withTenant(user.tenantId, (tx) =>
      tx.leadNote.create({ data: { tenantId: user.tenantId, leadId: id, userId: user.id, body } }),
    );
    await this.prisma.withTenant(user.tenantId, (tx) =>
      tx.leadActivity.create({
        data: { tenantId: user.tenantId, leadId: id, userId: user.id, type: 'NOTE_ADDED', after: { noteId: note.id }, ip },
      }),
    );
    return { id: note.id, createdAt: note.createdAt };
  }

  // ----------------------------------------------------------------- delete

  async remove(id: string, user: AuthUser, ip?: string) {
    const lead = await this.getScopedLeadOrThrow(id, user);
    if (user.role !== 'COMPANY_ADMIN') {
      throw new ForbiddenException({ code: 'PERMISSION_DENIED', message: 'Only company admins can delete leads' });
    }
    await this.prisma.withTenant(user.tenantId, (tx) =>
      tx.lead.update({ where: { id }, data: { deletedAt: new Date() } }),
    );
    await this.audit.log({
      tenantId: user.tenantId, actorType: 'USER', actorId: user.id,
      action: 'lead.deleted', entity: 'lead', entityId: id,
      before: { fullName: lead.fullName }, ip,
    });
    return { ok: true as const };
  }

  // ------------------------------------------------------------ deduplication

  /** Find duplicate groups by normalized phone (active leads only). */
  async duplicates(user: AuthUser) {
    const groups = await this.prisma.withTenant(user.tenantId, async (tx) => {
      const leads = await tx.lead.findMany({
        where: { deletedAt: null, mergedIntoId: null },
        select: { id: true, fullName: true, normalizedPhone: true, status: true, sourceId: true, campaignId: true, createdAt: true, assignedSalesId: true },
        orderBy: { createdAt: 'asc' },
      });
      const byPhone = new Map<string, typeof leads>();
      for (const lead of leads) {
        const list = byPhone.get(lead.normalizedPhone) ?? [];
        list.push(lead);
        byPhone.set(lead.normalizedPhone, list);
      }
      return [...byPhone.entries()]
        .filter(([, list]) => list.length > 1)
        .map(([phone, list]) => ({
          normalizedPhone: phone,
          maskedPhone: maskPhone(phone),
          leads: list.map((l) => ({ id: l.id, fullName: l.fullName, status: l.status, createdAt: l.createdAt })),
        }));
    });
    return { groups };
  }

  /**
   * Merge duplicates: the SOURCE lead is retired (kept for history), all
   * notes/activities/assignments/tasks move to the TARGET, and the latest
   * campaign attribution wins on the target while the older one is
   * preserved in the activity trail.
   */
  async merge(dto: MergeLeadsDto, user: AuthUser, ip?: string) {
    const [source, target] = await Promise.all([
      this.getScopedLeadOrThrow(dto.sourceId, user),
      this.getScopedLeadOrThrow(dto.targetId, user),
    ]);

    const latest = source.createdAt > target.createdAt ? source : target;
    await this.prisma.withTenant(user.tenantId, async (tx) => {
      await tx.leadNote.updateMany({ where: { leadId: source.id }, data: { leadId: target.id } });
      await tx.leadActivity.updateMany({ where: { leadId: source.id }, data: { leadId: target.id } });
      await tx.leadAssignment.updateMany({ where: { leadId: source.id }, data: { leadId: target.id } });
      await tx.task.updateMany({ where: { leadId: source.id }, data: { leadId: target.id } });
      await tx.deal.updateMany({ where: { leadId: source.id }, data: { leadId: target.id } });
      await tx.calendarEvent.updateMany({ where: { leadId: source.id }, data: { leadId: target.id } });
      await tx.callRecord.updateMany({ where: { leadId: source.id }, data: { leadId: target.id } });

      // preserve campaign attribution history
      if (source.campaignId && source.campaignId !== target.campaignId) {
        await tx.leadActivity.create({
          data: {
            tenantId: user.tenantId, leadId: target.id, userId: user.id, type: 'ATTRIBUTION_CHANGED',
            before: { campaignId: target.campaignId }, after: { campaignId: source.campaignId, mergedFrom: source.id },
          },
        });
      }

      await tx.lead.update({
        where: { id: target.id },
        data: {
          campaignId: latest.campaignId ?? target.campaignId,
          assignedSalesId: target.assignedSalesId ?? source.assignedSalesId,
          assignedManagerId: target.assignedManagerId ?? source.assignedManagerId,
        },
      });
      await tx.lead.update({
        where: { id: source.id },
        data: { mergedIntoId: target.id, deletedAt: new Date() },
      });
      await tx.leadActivity.create({
        data: {
          tenantId: user.tenantId, leadId: target.id, userId: user.id, type: 'MERGED',
          after: { mergedFrom: source.id, mergedInto: target.id }, ip,
        },
      });
    });

    await this.audit.log({
      tenantId: user.tenantId, actorType: 'USER', actorId: user.id,
      action: 'lead.merged', entity: 'lead', entityId: target.id,
      before: { sourceId: source.id }, after: { targetId: target.id }, ip,
    });
    return { ok: true as const, mergedInto: target.id };
  }

  // -------------------------------------------------------------- activities

  async activities(id: string, user: AuthUser, page = 1, pageSize = 50) {
    await this.getScopedLeadOrThrow(id, user);
    const [items, total] = await this.prisma.withTenant(user.tenantId, async (tx) =>
      Promise.all([
        tx.leadActivity.findMany({
          where: { leadId: id },
          orderBy: { createdAt: 'desc' },
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
        tx.leadActivity.count({ where: { leadId: id } }),
      ]),
    );
    return { items, total, page, pageSize };
  }

  // ---------------------------------------------------------------- internal

  private async getScopedLeadOrThrow(id: string, user: AuthUser): Promise<Lead> {
    const lead = await this.prisma.withTenant(user.tenantId, (tx) =>
      tx.lead.findFirst({ where: { id, deletedAt: null } }),
    );
    if (!lead) throw new NotFoundException({ code: 'LEAD_NOT_FOUND', message: 'Lead not found' });
    const allowed = await this.scope.canAccessLeadOf(user, lead.assignedSalesId);
    if (!allowed) throw new NotFoundException({ code: 'LEAD_NOT_FOUND', message: 'Lead not found' });
    return lead;
  }

  /** An assignee must be an ACTIVE SALES user of the same tenant (and within scope for managers). */
  private async assertValidAssignee(user: AuthUser, assigneeId: string): Promise<string | null> {
    const assignee = await this.prisma.user.findFirst({
      where: { id: assigneeId, tenantId: user.tenantId, status: 'ACTIVE', role: { in: ['SALES', 'MANAGER'] } },
      include: { manager: true },
    });
    if (!assignee) {
      throw new BadRequestException({ code: 'INVALID_ASSIGNEE', message: 'Assignee must be an active sales user in your company' });
    }
    if (user.role === 'MANAGER' && assignee.managerId !== user.id && assignee.id !== user.id) {
      throw new ForbiddenException({ code: 'PERMISSION_DENIED', message: 'Managers can only assign leads within their team' });
    }
    return assignee.managerId ?? (assignee.role === 'SALES' ? user.id : null);
  }

  private async recordAssignment(
    tenantId: string,
    leadId: string,
    fromUserId: string | null,
    toUserId: string,
    byUserId: string,
    reason: string,
  ) {
    await this.prisma.withTenant(tenantId, async (tx) => {
      await tx.leadAssignment.create({
        data: { tenantId, leadId, fromUserId, toUserId, assignedByUserId: byUserId, reason },
      });
      await tx.leadActivity.create({
        data: {
          tenantId, leadId, userId: byUserId,
          type: fromUserId ? 'REASSIGNED' : 'ASSIGNED',
          before: { assignedSalesId: fromUserId }, after: { assignedSalesId: toUserId },
        },
      });
    });
  }
}
