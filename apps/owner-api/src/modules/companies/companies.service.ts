import { Injectable, NotFoundException } from '@nestjs/common';
import { OwnerPrismaService } from '../../common/owner-prisma.module';
import { OwnerAuditService } from '../../common/owner-audit.service';
import type { OwnerUser } from '../../common/owner-auth.guard';

/** Company (tenant) management for the platform owner. */
@Injectable()
export class CompaniesService {
  constructor(
    private readonly prisma: OwnerPrismaService,
    private readonly audit: OwnerAuditService,
  ) {}

  async list(query: { status?: 'TRIAL' | 'ACTIVE' | 'SUSPENDED' | 'EXPIRED' | 'ALL'; q?: string; page?: number; pageSize?: number }) {
    const page = query.page ?? 1;
    const pageSize = Math.min(query.pageSize ?? 20, 100);
    const where = {
      ...(query.status && query.status !== 'ALL' ? { status: query.status } : {}),
      ...(query.q ? { name: { contains: query.q, mode: 'insensitive' as const } } : {}),
    };
    const [tenants, total] = await this.prisma.$transaction([
      this.prisma.tenant.findMany({
        where,
        include: {
          subscription: { include: { plan: true } },
          storageUsage: true,
          _count: { select: { users: true, projects: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.tenant.count({ where }),
    ]);

    const unitCounts = await this.prisma.unit.groupBy({
      by: ['tenantId'],
      where: { deletedAt: null },
      _count: { _all: true },
    });
    const unitMap = new Map(unitCounts.map((u) => [u.tenantId, u._count._all]));

    return {
      items: tenants.map((t) => ({
        id: t.id,
        name: t.name,
        status: t.status,
        locale: t.locale,
        createdAt: t.createdAt,
        trialEndsAt: t.trialEndsAt,
        subscription: t.subscription
          ? {
              status: t.subscription.status,
              startedAt: t.subscription.startedAt,
              expiresAt: t.subscription.expiresAt,
              planName: t.subscription.plan?.nameEn ?? null,
              planNameAr: t.subscription.plan?.nameAr ?? null,
            }
          : null,
        usage: {
          users: t._count.users,
          projects: t._count.projects,
          units: unitMap.get(t.id) ?? 0,
          storageBytes: Number(t.storageUsage?.bytesUsed ?? 0),
        },
      })),
      total,
      page,
      pageSize,
    };
  }

  async detail(id: string) {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id },
      include: {
        subscription: { include: { plan: true } },
        storageUsage: true,
        trialUsage: true,
        _count: { select: { users: true, projects: true, leads: true, supportTickets: true } },
      },
    });
    if (!tenant) throw new NotFoundException({ code: 'COMPANY_NOT_FOUND', message: 'Company not found' });
    const [unitCount, payments, users] = await Promise.all([
      this.prisma.unit.count({ where: { tenantId: id, deletedAt: null } }),
      this.prisma.payment.findMany({
        where: { tenantId: id },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      this.prisma.user.findMany({
        where: { tenantId: id },
        select: { id: true, email: true, fullName: true, role: true, status: true, lastLoginAt: true },
        orderBy: { createdAt: 'asc' },
      }),
    ]);
    return {
      id: tenant.id,
      name: tenant.name,
      status: tenant.status,
      locale: tenant.locale,
      createdAt: tenant.createdAt,
      trialEndsAt: tenant.trialEndsAt,
      subscription: tenant.subscription
        ? {
            status: tenant.subscription.status,
            startedAt: tenant.subscription.startedAt,
            expiresAt: tenant.subscription.expiresAt,
            plan: tenant.subscription.plan
              ? { code: tenant.subscription.plan.code, nameEn: tenant.subscription.plan.nameEn, nameAr: tenant.subscription.plan.nameAr, userLimit: tenant.subscription.plan.userLimit, unitLimit: tenant.subscription.plan.unitLimit }
              : null,
          }
        : null,
      usage: {
        users: tenant._count.users,
        projects: tenant._count.projects,
        leads: tenant._count.leads,
        units: unitCount,
        storageBytes: Number(tenant.storageUsage?.bytesUsed ?? 0),
        importExportUsed: tenant.trialUsage?.importExportCount ?? 0,
      },
      users,
      payments: payments.map((p) => ({
        id: p.id,
        status: p.status,
        amountEgp: Number(p.amountEgp),
        durationMonths: p.durationMonths,
        referenceNumber: p.referenceNumber,
        createdAt: p.createdAt,
      })),
    };
  }

  async setStatus(id: string, status: 'ACTIVE' | 'SUSPENDED', owner: OwnerUser, ip?: string) {
    const tenant = await this.prisma.tenant.findUnique({ where: { id } });
    if (!tenant) throw new NotFoundException({ code: 'COMPANY_NOT_FOUND', message: 'Company not found' });
    await this.prisma.tenant.update({ where: { id }, data: { status } });
    if (status === 'SUSPENDED') {
      // kill every active session of this tenant's users immediately
      await this.prisma.refreshToken.updateMany({
        where: { revokedAt: null, user: { tenantId: id } },
        data: { revokedAt: new Date() },
      });
    }
    await this.audit.log({
      ownerId: owner.id,
      action: `tenant.${status.toLowerCase()}`,
      entity: 'tenant',
      entityId: id,
      before: { status: tenant.status },
      after: { status },
      ip,
    });
    return { ok: true as const, status };
  }
}
