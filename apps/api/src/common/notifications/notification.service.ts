import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.module';

export type NotificationType =
  | 'LEAD_ASSIGNED' | 'TASK_DUE' | 'FOLLOW_UP_DUE'
  | 'PAYMENT_SUBMITTED' | 'PAYMENT_APPROVED' | 'PAYMENT_REJECTED'
  | 'TRIAL_EXPIRING' | 'TRIAL_EXPIRED'
  | 'SUBSCRIPTION_EXPIRING' | 'SUBSCRIPTION_EXPIRED'
  | 'INTEGRATION_ERROR' | 'AUTOMATION' | 'SYSTEM';

/**
 * In-app notifications with an owner-audience channel (tenantId null).
 * Email delivery rides on top of EmailService when configured (pending state).
 */
@Injectable()
export class NotificationService {
  constructor(private readonly prisma: PrismaService) {}

  async notifyUsers(params: {
    tenantId: string;
    userIds: string[];
    type: NotificationType;
    title: string;
    body: string;
    entity?: string;
    entityId?: string;
  }): Promise<void> {
    if (params.userIds.length === 0) return;
    await this.prisma.notification.createMany({
      data: params.userIds.map((userId) => ({
        audience: 'TENANT' as const,
        tenantId: params.tenantId,
        userId,
        type: params.type,
        title: params.title,
        body: params.body,
        entity: params.entity,
        entityId: params.entityId,
      })),
    });
  }

  async notifyTenantAdmins(params: {
    tenantId: string;
    type: NotificationType;
    title: string;
    body: string;
    entity?: string;
    entityId?: string;
  }): Promise<void> {
    const admins = await this.prisma.user.findMany({
      where: { tenantId: params.tenantId, role: 'COMPANY_ADMIN', status: 'ACTIVE' },
      select: { id: true },
    });
    await this.notifyUsers({ ...params, userIds: admins.map((a) => a.id) });
  }

  async notifyRole(params: {
    tenantId: string;
    roles: Array<'COMPANY_ADMIN' | 'MANAGER' | 'SALES'>;
    type: NotificationType;
    title: string;
    body: string;
    entity?: string;
    entityId?: string;
  }): Promise<void> {
    const users = await this.prisma.user.findMany({
      where: { tenantId: params.tenantId, role: { in: params.roles }, status: 'ACTIVE' },
      select: { id: true },
    });
    await this.notifyUsers({ ...params, userIds: users.map((u) => u.id) });
  }

  async notifyOwner(params: {
    type: NotificationType;
    title: string;
    body: string;
    entity?: string;
    entityId?: string;
  }): Promise<void> {
    await this.prisma.notification.create({
      data: {
        audience: 'OWNER',
        type: params.type,
        title: params.title,
        body: params.body,
        entity: params.entity,
        entityId: params.entityId,
      },
    });
  }

  list(where: Prisma.NotificationWhereInput, page = 1, pageSize = 20) {
    return this.prisma.notification.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
    });
  }

  async unreadCount(where: Prisma.NotificationWhereInput): Promise<number> {
    return this.prisma.notification.count({ where: { ...where, readAt: null } });
  }
}
