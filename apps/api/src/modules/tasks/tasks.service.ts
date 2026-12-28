import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.module';
import { ScopeService } from '../../common/guards/scope.service';
import { NotificationService } from '../../common/notifications/notification.service';
import { AuditService } from '../../common/audit/audit.service';
import type { AuthUser } from '../../common/decorators/auth.decorators';
import type { CreateTaskSchema, TaskQuerySchema, UpdateTaskSchema } from '../dto';
import type { z } from 'zod';

type CreateTaskDto = z.infer<typeof CreateTaskSchema>;
type UpdateTaskDto = z.infer<typeof UpdateTaskSchema>;
type TaskQueryDto = z.infer<typeof TaskQuerySchema>;

@Injectable()
export class TasksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scope: ScopeService,
    private readonly notifications: NotificationService,
    private readonly audit: AuditService,
  ) {}

  async list(query: TaskQueryDto, user: AuthUser) {
    const scope = await this.scope.taskScope(user);
    const now = new Date();
    const todayEnd = new Date();
    todayEnd.setHours(23, 59, 59, 999);

    const where: Prisma.TaskWhereInput = {
      ...scope,
      ...(query.status ? { status: query.status } : {}),
      ...(query.type ? { type: query.type } : {}),
      ...(query.leadId ? { leadId: query.leadId } : {}),
      ...(query.bucket === 'today' ? { status: { in: ['OPEN', 'IN_PROGRESS'] }, dueAt: { lte: todayEnd } } : {}),
      ...(query.bucket === 'overdue' ? { status: { in: ['OPEN', 'IN_PROGRESS'] }, dueAt: { lt: now } } : {}),
      ...(query.bucket === 'upcoming' ? { status: { in: ['OPEN', 'IN_PROGRESS'] }, dueAt: { gt: todayEnd } } : {}),
      ...(query.bucket === 'completed' ? { status: 'DONE' } : {}),
      ...(query.assigneeId ? { assigneeId: query.assigneeId } : {}),
    };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.task.findMany({
        where,
        include: {
          lead: { select: { id: true, fullName: true } },
          assignee: { select: { id: true, fullName: true } },
        },
        orderBy: [
          { status: 'asc' },
          { dueAt: query.bucket === 'completed' ? 'desc' : 'asc' },
        ],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.task.count({ where }),
    ]);

    // "Uncontacted new leads" work item: new leads assigned to the visible
    // team that were never contacted.
    const leadScope = await this.scope.leadScope(user);
    const uncontacted = await this.prisma.withTenant(user.tenantId, (tx) =>
      tx.lead.count({ where: { ...leadScope, status: 'NEW', lastContactedAt: null, deletedAt: null } }),
    );

    return {
      items: items.map((t) => ({
        id: t.id,
        title: t.title,
        description: t.description,
        type: t.type,
        priority: t.priority,
        status: t.status,
        dueAt: t.dueAt,
        completedAt: t.completedAt,
        leadId: t.leadId,
        leadName: t.lead?.fullName ?? null,
        assigneeId: t.assigneeId,
        assigneeName: t.assignee?.fullName ?? null,
      })),
      total,
      page: query.page,
      pageSize: query.pageSize,
      meta: { uncontactedNewLeads: uncontacted },
    };
  }

  async create(dto: CreateTaskDto, user: AuthUser, ip?: string) {
    if (dto.leadId) await this.assertLeadVisible(dto.leadId, user);

    let assigneeId = dto.assigneeId ?? user.id;
    if (assigneeId !== user.id) {
      // Only admins and managers assign to others (managers: within their team).
      const target = await this.prisma.user.findFirst({
        where: { id: assigneeId, tenantId: user.tenantId, status: 'ACTIVE' },
      });
      if (!target) throw new BadRequestException({ code: 'INVALID_ASSIGNEE', message: 'Assignee not found' });
      if (user.role === 'MANAGER' && target.managerId !== user.id && target.id !== user.id) {
        throw new ForbiddenException({ code: 'PERMISSION_DENIED', message: 'Managers can only assign to their team' });
      }
      if (user.role === 'SALES') throw new ForbiddenException({ code: 'PERMISSION_DENIED', message: 'Sales users can only create tasks for themselves' });
    }

    const task = await this.prisma.task.create({
      data: {
        tenantId: user.tenantId,
        leadId: dto.leadId ?? null,
        assigneeId,
        createdById: user.id,
        title: dto.title,
        description: dto.description ?? null,
        type: dto.type,
        priority: dto.priority,
        dueAt: new Date(dto.dueAt),
      },
    });

    if (assigneeId !== user.id) {
      await this.notifications.notifyUsers({
        tenantId: user.tenantId,
        userIds: [assigneeId],
        type: 'TASK_DUE',
        title: 'مهمة جديدة',
        body: dto.title,
        entity: 'task',
        entityId: task.id,
      });
    }
    await this.audit.log({
      tenantId: user.tenantId, actorType: 'USER', actorId: user.id,
      action: 'task.created', entity: 'task', entityId: task.id, after: { title: dto.title, assigneeId }, ip,
    });
    return task;
  }

  async update(id: string, dto: UpdateTaskDto, user: AuthUser, ip?: string) {
    const task = await this.prisma.task.findFirst({ where: { id, tenantId: user.tenantId } });
    if (!task) throw new NotFoundException({ code: 'TASK_NOT_FOUND', message: 'Task not found' });

    const ids = await this.scope.visibleUserIds(user);
    if (ids && !ids.includes(task.assigneeId) && task.createdById !== user.id) {
      throw new NotFoundException({ code: 'TASK_NOT_FOUND', message: 'Task not found' });
    }
    if (user.role === 'SALES' && task.assigneeId !== user.id) {
      throw new ForbiddenException({ code: 'PERMISSION_DENIED', message: 'Sales users can only update their own tasks' });
    }

    const updated = await this.prisma.task.update({
      where: { id },
      data: {
        ...(dto.title !== undefined ? { title: dto.title } : {}),
        ...(dto.description !== undefined ? { description: dto.description ?? null } : {}),
        ...(dto.priority !== undefined ? { priority: dto.priority } : {}),
        ...(dto.dueAt !== undefined ? { dueAt: new Date(dto.dueAt) } : {}),
        ...(dto.status !== undefined
          ? { status: dto.status, completedAt: dto.status === 'DONE' ? new Date() : null }
          : {}),
        ...(dto.assigneeId !== undefined ? { assigneeId: dto.assigneeId } : {}),
      },
    });
    await this.audit.log({
      tenantId: user.tenantId, actorType: 'USER', actorId: user.id,
      action: 'task.updated', entity: 'task', entityId: id,
      before: { status: task.status }, after: dto, ip,
    });
    return updated;
  }

  async complete(id: string, user: AuthUser, ip?: string) {
    return this.update(id, { status: 'DONE' }, user, ip);
  }

  private async assertLeadVisible(leadId: string, user: AuthUser) {
    const lead = await this.prisma.withTenant(user.tenantId, (tx) =>
      tx.lead.findFirst({ where: { id: leadId, deletedAt: null } }),
    );
    if (!lead) throw new BadRequestException({ code: 'INVALID_LEAD', message: 'Lead not found' });
    const allowed = await this.scope.canAccessLeadOf(user, lead.assignedSalesId);
    if (!allowed) throw new BadRequestException({ code: 'INVALID_LEAD', message: 'Lead not found' });
  }
}
