import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.module';
import { PasswordService } from '../auth/password.service';
import { AuditService } from '../../common/audit/audit.service';
import { ScopeService } from '../../common/guards/scope.service';
import { NotificationService } from '../../common/notifications/notification.service';
import { CryptoService } from '../../common/crypto/crypto.service';
import type { AuthUser } from '../../common/decorators/auth.decorators';
import { z } from 'zod';
import { PasswordSchema, PhoneSchema, EmailSchema } from '../auth/dto';

export const CreateUserSchema = z.object({
  email: EmailSchema,
  fullName: z.string().min(2).max(120),
  phone: PhoneSchema,
  role: z.enum(['MANAGER', 'SALES']),
  managerId: z.string().optional().nullable(),
  password: PasswordSchema,
});

export const UpdateUserSchema = z.object({
  fullName: z.string().min(2).max(120).optional(),
  phone: PhoneSchema,
  role: z.enum(['MANAGER', 'SALES']).optional(),
  managerId: z.string().optional().nullable(),
  status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
});

export const WhatsAppConnectionSchema = z.object({
  displayName: z.string().min(2).max(120).optional(),
  phoneNumberId: z.string().min(1).max(80),
  accessToken: z.string().min(10).max(400),
  wabaId: z.string().min(1).max(80).optional(),
});

type CreateUserDto = z.infer<typeof CreateUserSchema>;
type UpdateUserDto = z.infer<typeof UpdateUserSchema>;

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly password: PasswordService,
    private readonly audit: AuditService,
    private readonly scope: ScopeService,
    private readonly notifications: NotificationService,
    private readonly crypto: CryptoService,
  ) {}

  /** Team list: admin sees everyone; managers their team; sales only themselves. */
  async list(user: AuthUser) {
    const ids = await this.scope.visibleUserIds(user);
    const users = await this.prisma.user.findMany({
      where: { tenantId: user.tenantId, ...(ids ? { id: { in: ids } } : {}) },
      include: { manager: { select: { id: true, fullName: true } } },
      orderBy: [{ role: 'asc' }, { createdAt: 'asc' }],
    });
    return {
      items: users.map((u) => ({
        id: u.id,
        email: u.email,
        fullName: u.fullName,
        phone: u.phone,
        role: u.role,
        status: u.status,
        managerId: u.managerId,
        managerName: u.manager?.fullName ?? null,
        mfaEnabled: u.mfaEnabled,
        createdAt: u.createdAt,
      })),
    };
  }

  /**
   * Admins create managers & sales; managers may create ONLY sales users
   * assigned to themselves. Package user limits are enforced server-side
   * (hard cap for plans without extra users; extra-user billing shows up
   * on the renewal preview for eligible plans).
   */
  async create(dto: CreateUserDto, user: AuthUser, ip?: string) {
    if (user.role === 'MANAGER') {
      if (dto.role !== 'SALES') {
        throw new ForbiddenException({ code: 'PERMISSION_DENIED', message: 'Managers can only add sales employees' });
      }
      dto.managerId = user.id; // forced to their own team
    }

    const tenant = await this.prisma.tenant.findUniqueOrThrow({
      where: { id: user.tenantId },
      include: { subscription: { include: { plan: true } }, _count: { select: { users: true } } },
    });
    const plan = tenant.subscription?.plan;
    const current = tenant._count.users;
    if (plan && !plan.allowExtraUsers && current >= plan.userLimit) {
      throw new ForbiddenException({
        code: 'USER_LIMIT_REACHED',
        message: `Your plan allows ${plan.userLimit} users (${current} active). Upgrade your package to add more team members.`,
      });
    }
    if (plan?.allowExtraUsers && current >= this.envExtraThreshold(user)) {
      // eligible for extra users — allowed, billed at renewal
    }

    const dup = await this.prisma.user.findFirst({ where: { email: dto.email } });
    if (dup) throw new BadRequestException({ code: 'EMAIL_TAKEN', message: 'This email is already in use' });

    if (dto.managerId) {
      const manager = await this.prisma.user.findFirst({
        where: { id: dto.managerId, tenantId: user.tenantId, role: 'MANAGER', status: 'ACTIVE' },
      });
      if (!manager) throw new BadRequestException({ code: 'INVALID_MANAGER', message: 'Manager not found' });
    }

    const created = await this.prisma.user.create({
      data: {
        tenantId: user.tenantId,
        email: dto.email,
        fullName: dto.fullName,
        phone: dto.phone ?? null,
        role: dto.role,
        managerId: dto.managerId ?? null,
        passwordHash: await this.password.hash(dto.password),
      },
    });
    await this.audit.log({
      tenantId: user.tenantId, actorType: 'USER', actorId: user.id,
      action: 'user.created', entity: 'user', entityId: created.id,
      after: { email: dto.email, role: dto.role, managerId: dto.managerId ?? null }, ip,
    });
    return { id: created.id, email: created.email, role: created.role };
  }

  async update(id: string, dto: UpdateUserDto, user: AuthUser, ip?: string) {
    const target = await this.prisma.user.findFirst({ where: { id, tenantId: user.tenantId } });
    if (!target) throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'User not found' });
    if (user.role === 'MANAGER') {
      const ids = await this.scope.visibleUserIds(user);
      if (!ids?.includes(id) || target.id === user.id) {
        throw new ForbiddenException({ code: 'PERMISSION_DENIED', message: 'You can only manage your team members' });
      }
      if (dto.role && dto.role !== 'SALES') {
        throw new ForbiddenException({ code: 'PERMISSION_DENIED', message: 'Managers cannot change roles' });
      }
    }
    if (dto.role && user.role !== 'COMPANY_ADMIN') {
      throw new ForbiddenException({ code: 'PERMISSION_DENIED', message: 'Only admins change roles' });
    }
    if (dto.status === 'INACTIVE' && target.id === user.id) {
      throw new BadRequestException({ code: 'SELF_DEACTIVATION', message: 'You cannot deactivate yourself' });
    }

    const updated = await this.prisma.user.update({
      where: { id },
      data: {
        ...(dto.fullName !== undefined ? { fullName: dto.fullName } : {}),
        ...(dto.phone !== undefined ? { phone: dto.phone ?? null } : {}),
        ...(dto.role !== undefined ? { role: dto.role } : {}),
        ...(dto.managerId !== undefined ? { managerId: dto.managerId ?? null } : {}),
        ...(dto.status !== undefined ? { status: dto.status } : {}),
      },
    });
    if (dto.status === 'INACTIVE') {
      // revoke sessions immediately
      await this.prisma.refreshToken.updateMany({
        where: { userId: id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    await this.audit.log({
      tenantId: user.tenantId, actorType: 'USER', actorId: user.id,
      action: 'user.updated', entity: 'user', entityId: id,
      before: { status: target.status, role: target.role }, after: dto, ip,
    });
    return { id: updated.id, status: updated.status };
  }

  /** Personal daily activity history (for the sales user's own view). */
  async performance(userId: string, user: AuthUser) {
    if (user.role === 'SALES' && userId !== user.id) {
      const ids = await this.scope.visibleUserIds(user);
      if (!ids?.includes(userId)) {
        throw new ForbiddenException({ code: 'PERMISSION_DENIED', message: 'Not allowed' });
      }
    }
    const target = await this.prisma.user.findFirst({ where: { id: userId, tenantId: user.tenantId } });
    if (!target) throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'User not found' });

    const dayAgo = new Date(Date.now() - 24 * 3600 * 1000);
    const [calls, tasksDone, leadsTouched] = await Promise.all([
      this.prisma.callRecord.count({ where: { tenantId: user.tenantId, userId, occurredAt: { gte: dayAgo } } }),
      this.prisma.task.count({ where: { tenantId: user.tenantId, assigneeId: userId, status: 'DONE', completedAt: { gte: dayAgo } } }),
      this.prisma.withTenant(user.tenantId, (tx) =>
        tx.lead.count({ where: { assignedSalesId: userId, updatedAt: { gte: dayAgo } } }),
      ),
    ]);
    return { userId, callsToday: calls, tasksDoneToday: tasksDone, leadsTouchedToday: leadsTouched };
  }

  /**
   * Per-user approved WhatsApp Cloud API connection. Credentials are stored
   * AES-256-GCM encrypted and NEVER returned to the client (not even to
   * the owner) — only a masked hint.
   */
  async setWhatsAppConnection(userId: string, dto: z.infer<typeof WhatsAppConnectionSchema>, user: AuthUser, ip?: string) {
    const target = await this.prisma.user.findFirst({ where: { id: userId, tenantId: user.tenantId } });
    if (!target) throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'User not found' });
    if (user.role === 'SALES' && userId !== user.id) {
      throw new ForbiddenException({ code: 'PERMISSION_DENIED', message: 'Sales users can only configure their own connection' });
    }

    const encrypted = this.crypto.encryptJson(dto);
    const integrationKey = `${user.tenantId}:WHATSAPP_USER:${userId}`;

    await this.prisma.integration.upsert({
      where: { integrationKey },
      create: { tenantId: user.tenantId, userId, provider: 'WHATSAPP_USER', integrationKey, credentialsEnc: encrypted, status: 'PENDING_CONFIGURATION' },
      update: { credentialsEnc: encrypted, status: 'PENDING_CONFIGURATION' },
    });
    await this.audit.log({
      tenantId: user.tenantId, actorType: 'USER', actorId: user.id,
      action: 'integration.whatsapp_user_configured', entity: 'user', entityId: userId, ip,
    });
    return { ok: true as const, status: 'PENDING_CONFIGURATION' as const };
  }

  async disconnectWhatsApp(userId: string, user: AuthUser, ip?: string) {
    if (user.role === 'SALES' && userId !== user.id) {
      throw new ForbiddenException({ code: 'PERMISSION_DENIED', message: 'Sales users can only remove their own connection' });
    }
    await this.prisma.integration.deleteMany({
      where: { tenantId: user.tenantId, provider: 'WHATSAPP_USER', userId },
    });
    await this.audit.log({
      tenantId: user.tenantId, actorType: 'USER', actorId: user.id,
      action: 'integration.whatsapp_user_removed', entity: 'user', entityId: userId, ip,
    });
    return { ok: true as const };
  }

  private envExtraThreshold(_user: AuthUser): number {
    return 30; // matches EXTRA_USER_THRESHOLD in config
  }
}
