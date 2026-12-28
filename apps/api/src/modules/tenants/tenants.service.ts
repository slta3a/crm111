import { BadRequestException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { z } from 'zod';
import { PrismaService } from '../../common/prisma/prisma.module';
import { AuditService } from '../../common/audit/audit.service';
import { StorageService } from '../../common/storage/storage.service';
import { PasswordService } from '../auth/password.service';
import { PasswordSchema } from '../auth/dto';
import type { AuthUser } from '../../common/decorators/auth.decorators';

export const UpdateTenantSchema = z.object({
  name: z.string().min(2).max(120).optional(),
  locale: z.enum(['ar', 'en']).optional(),
  timezone: z.string().max(60).optional(),
  brandColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
});

export const UpdateDistributionSchema = z.object({
  isEnabled: z.boolean().optional(),
  strategy: z.enum(['ROUND_ROBIN', 'WEIGHTED']).optional(),
  scheduleCron: z.string().max(40).optional(),
  respectQuotas: z.boolean().optional(),
  slaHours: z.number().int().min(1).max(720).nullable().optional(),
  quotas: z
    .array(
      z.object({
        userId: z.string(),
        dailyQuota: z.number().int().min(0).max(500),
        weight: z.number().int().min(0).max(100),
        isActive: z.boolean(),
      }),
    )
    .optional(),
});

export const NotificationPrefsSchema = z.object({
  taskReminders: z.boolean().default(true),
  leadAssigned: z.boolean().default(true),
  dailyDigest: z.boolean().default(false),
  email: z.boolean().default(false),
});

type UpdateTenantDto = z.infer<typeof UpdateTenantSchema>;
type UpdateDistributionDto = z.infer<typeof UpdateDistributionSchema>;

@Injectable()
export class TenantsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
    private readonly password: PasswordService,
  ) {}

  async profile(user: AuthUser) {
    const tenant = await this.prisma.tenant.findUniqueOrThrow({
      where: { id: user.tenantId },
      include: { storageUsage: true },
    });
    return {
      id: tenant.id,
      name: tenant.name,
      locale: tenant.locale,
      timezone: tenant.timezone,
      logoPath: tenant.logoPath,
      brandColor: tenant.brandColor,
      createdAt: tenant.createdAt,
      storage: {
        bytesUsed: Number(tenant.storageUsage?.bytesUsed ?? 0),
        filesCount: tenant.storageUsage?.filesCount ?? 0,
      },
    };
  }

  async update(dto: UpdateTenantDto, user: AuthUser, ip?: string) {
    const before = await this.prisma.tenant.findUniqueOrThrow({ where: { id: user.tenantId } });
    const updated = await this.prisma.tenant.update({
      where: { id: user.tenantId },
      data: {
        ...(dto.name !== undefined ? { name: dto.name } : {}),
        ...(dto.locale !== undefined ? { locale: dto.locale } : {}),
        ...(dto.timezone !== undefined ? { timezone: dto.timezone } : {}),
        ...(dto.brandColor !== undefined ? { brandColor: dto.brandColor } : {}),
      },
    });
    await this.audit.log({
      tenantId: user.tenantId, actorType: 'USER', actorId: user.id,
      action: 'tenant.updated', entity: 'tenant', entityId: user.tenantId,
      before: { name: before.name, locale: before.locale, brandColor: before.brandColor },
      after: dto, ip,
    });
    return { id: updated.id, name: updated.name, locale: updated.locale };
  }

  async uploadLogo(file: Express.Multer.File, user: AuthUser, ip?: string) {
    const stored = await this.storage.save(user.tenantId, 'logo', file);
    await this.prisma.tenant.update({
      where: { id: user.tenantId },
      data: { logoPath: stored.path },
    });
    await this.audit.log({
      tenantId: user.tenantId, actorType: 'USER', actorId: user.id,
      action: 'tenant.logo_uploaded', entity: 'tenant', entityId: user.tenantId,
      after: { path: stored.path }, ip,
    });
    return { logoPath: stored.path };
  }

  // ------------------------------------------------------------ distribution

  async getDistribution(user: AuthUser) {
    const config = await this.prisma.distributionConfig.findUniqueOrThrow({
      where: { tenantId: user.tenantId },
      include: { quotas: { include: { user: { select: { fullName: true, email: true } } } } },
    });
    return {
      isEnabled: config.isEnabled,
      strategy: config.strategy,
      scheduleCron: config.scheduleCron,
      respectQuotas: config.respectQuotas,
      slaHours: config.slaHours,
      quotas: config.quotas.map((q) => ({
        userId: q.userId,
        userName: q.user.fullName,
        dailyQuota: q.dailyQuota,
        weight: q.weight,
        isActive: q.isActive,
      })),
    };
  }

  async updateDistribution(dto: UpdateDistributionDto, user: AuthUser, ip?: string) {
    const config = await this.prisma.distributionConfig.findUnique({ where: { tenantId: user.tenantId } });
    if (!config) throw new NotFoundException({ code: 'CONFIG_NOT_FOUND', message: 'Distribution config missing' });

    if (dto.quotas) {
      const userIds = dto.quotas.map((q) => q.userId);
      const users = await this.prisma.user.findMany({
        where: { tenantId: user.tenantId, id: { in: userIds }, role: 'SALES' },
        select: { id: true },
      });
      if (users.length !== userIds.length) {
        throw new BadRequestException({ code: 'INVALID_QUOTA_USERS', message: 'Quotas can only target sales users' });
      }
    }

    await this.prisma.distributionConfig.update({
      where: { tenantId: user.tenantId },
      data: {
        ...(dto.isEnabled !== undefined ? { isEnabled: dto.isEnabled } : {}),
        ...(dto.strategy !== undefined ? { strategy: dto.strategy } : {}),
        ...(dto.scheduleCron !== undefined ? { scheduleCron: dto.scheduleCron } : {}),
        ...(dto.respectQuotas !== undefined ? { respectQuotas: dto.respectQuotas } : {}),
        ...(dto.slaHours !== undefined ? { slaHours: dto.slaHours } : {}),
      },
    });

    if (dto.quotas) {
      for (const q of dto.quotas) {
        await this.prisma.distributionQuota.upsert({
          where: { userId: q.userId },
          create: { configId: config.id, userId: q.userId, dailyQuota: q.dailyQuota, weight: q.weight, isActive: q.isActive },
          update: { dailyQuota: q.dailyQuota, weight: q.weight, isActive: q.isActive },
        });
      }
    }

    await this.audit.log({
      tenantId: user.tenantId, actorType: 'USER', actorId: user.id,
      action: 'distribution.updated', entity: 'distribution_config', entityId: config.id,
      before: { isEnabled: config.isEnabled, strategy: config.strategy },
      after: dto, ip,
    });
    return this.getDistribution(user);
  }

  // ------------------------------------------------------------ user prefs

  async updateNotificationPrefs(dto: z.infer<typeof NotificationPrefsSchema>, user: AuthUser) {
    await this.prisma.user.update({
      where: { id: user.id },
      data: { notificationPrefs: dto },
    });
    return { ok: true as const };
  }

  async getNotificationPrefs(user: AuthUser) {
    const u = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    return (
      u.notificationPrefs ?? { taskReminders: true, leadAssigned: true, dailyDigest: false, email: false }
    );
  }

  /** Change own email — requires current password. */
  async changeEmail(newEmail: string, currentPassword: string, user: AuthUser, ip?: string) {
    const dbUser = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    if (!(await this.password.verify(dbUser.passwordHash, currentPassword))) {
      throw new UnauthorizedException({ code: 'CURRENT_PASSWORD_INVALID', message: 'Current password is incorrect' });
    }
    const taken = await this.prisma.user.findFirst({ where: { email: newEmail } });
    if (taken) throw new BadRequestException({ code: 'EMAIL_TAKEN', message: 'Email already in use' });
    await this.prisma.user.update({ where: { id: user.id }, data: { email: newEmail } });
    await this.audit.log({
      tenantId: user.tenantId, actorType: 'USER', actorId: user.id,
      action: 'user.email_changed', entity: 'user', entityId: user.id,
      before: { email: dbUser.email }, after: { email: newEmail }, ip,
    });
    return { ok: true as const };
  }
}
