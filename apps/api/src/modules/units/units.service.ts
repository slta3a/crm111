import { BadRequestException, ForbiddenException, HttpException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.module';
import { AuditService } from '../../common/audit/audit.service';
import type { AuthUser } from '../../common/decorators/auth.decorators';
import type { CreateUnitSchema, ReserveUnitSchema, UpdateUnitSchema } from '../dto';
import type { z } from 'zod';

type CreateUnitDto = z.infer<typeof CreateUnitSchema>;
type UpdateUnitDto = z.infer<typeof UpdateUnitSchema>;
type ReserveUnitDto = z.infer<typeof ReserveUnitSchema>;

/**
 * Real-estate inventory with package-based unit limits.
 * The quota is enforced SERVER-SIDE on every create — the client cannot
 * bypass it. Plans with unitLimit = -1 are unlimited.
 */
@Injectable()
export class UnitsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(user: AuthUser, query: { projectId?: string; status?: string; page?: number; pageSize?: number; q?: string }) {
    const page = query.page ?? 1;
    const pageSize = Math.min(query.pageSize ?? 50, 100);
    const where: Prisma.UnitWhereInput = {
      tenantId: user.tenantId,
      deletedAt: null,
      ...(query.projectId ? { projectId: query.projectId } : {}),
      ...(query.status ? { status: query.status as never } : {}),
      ...(query.q ? { code: { contains: query.q, mode: 'insensitive' } } : {}),
    };
    const { items, total, quota } = await this.prisma.withTenant(user.tenantId, async (tx) => {
      const [rows, count] = await Promise.all([
        tx.unit.findMany({
          where,
          include: { project: { select: { id: true, name: true } } },
          orderBy: { code: 'asc' },
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
        tx.unit.count({ where }),
      ]);
      return { items: rows, total: count, quota: 0 };
    });

    const usage = await this.usage(user.tenantId);
    return {
      items: items.map((u) => ({
        id: u.id,
        code: u.code,
        projectId: u.projectId,
        projectName: u.project.name,
        building: u.building,
        floor: u.floor,
        areaSqm: u.areaSqm ? Number(u.areaSqm) : null,
        bedrooms: u.bedrooms,
        bathrooms: u.bathrooms,
        type: u.type,
        priceEgp: Number(u.priceEgp),
        downPaymentEgp: u.downPaymentEgp ? Number(u.downPaymentEgp) : null,
        installmentPlan: u.installmentPlan,
        status: u.status,
      })),
      total,
      page,
      pageSize,
      usage,
    };
  }

  /** Current unit usage vs the tenant's package limit. */
  async usage(tenantId: string) {
    const tenant = await this.prisma.tenant.findUniqueOrThrow({
      where: { id: tenantId },
      include: { subscription: { include: { plan: true } } },
    });
    const count = await this.prisma.withTenant(tenantId, (tx) =>
      tx.unit.count({ where: { deletedAt: null } }),
    );
    const limit = tenant.subscription?.plan?.unitLimit ?? 0;
    return { used: count, limit, unlimited: limit === -1, remaining: limit === -1 ? null : Math.max(0, limit - count) };
  }

  async create(dto: CreateUnitDto, user: AuthUser, ip?: string) {
    const project = await this.prisma.project.findFirst({
      where: { id: dto.projectId, tenantId: user.tenantId, deletedAt: null },
    });
    if (!project) throw new BadRequestException({ code: 'INVALID_PROJECT', message: 'Project not found' });

    const usage = await this.usage(user.tenantId);
    if (!usage.unlimited && usage.used >= usage.limit) {
      throw new HttpException(
        {
          code: 'UNIT_QUOTA_EXCEEDED',
          message: `Your plan includes ${usage.limit} units and the quota is full. Upgrade your package to upload more units.`,
        },
        403,
      );
    }

    const unit = await this.prisma.withTenant(user.tenantId, (tx) =>
      tx.unit.create({
        data: {
          tenantId: user.tenantId,
          projectId: dto.projectId,
          code: dto.code,
          building: dto.building ?? null,
          floor: dto.floor ?? null,
          areaSqm: dto.areaSqm ?? null,
          bedrooms: dto.bedrooms ?? null,
          bathrooms: dto.bathrooms ?? null,
          type: dto.type,
          priceEgp: dto.priceEgp,
          downPaymentEgp: dto.downPaymentEgp ?? null,
          installmentPlan: (dto.installmentPlan ?? undefined) as Prisma.InputJsonValue | undefined,
        },
      }),
    );
    await this.audit.log({
      tenantId: user.tenantId, actorType: 'USER', actorId: user.id,
      action: 'unit.created', entity: 'unit', entityId: unit.id,
      after: { code: dto.code, priceEgp: dto.priceEgp }, ip,
    });
    return unit;
  }

  async update(id: string, dto: UpdateUnitDto, user: AuthUser, ip?: string) {
    const unit = await this.prisma.withTenant(user.tenantId, (tx) =>
      tx.unit.findFirst({ where: { id, deletedAt: null } }),
    );
    if (!unit) throw new NotFoundException({ code: 'UNIT_NOT_FOUND', message: 'Unit not found' });
    const updated = await this.prisma.withTenant(user.tenantId, (tx) =>
      tx.unit.update({
        where: { id },
        data: {
          ...(dto.code !== undefined ? { code: dto.code } : {}),
          ...(dto.building !== undefined ? { building: dto.building ?? null } : {}),
          ...(dto.floor !== undefined ? { floor: dto.floor ?? null } : {}),
          ...(dto.areaSqm !== undefined ? { areaSqm: dto.areaSqm ?? null } : {}),
          ...(dto.bedrooms !== undefined ? { bedrooms: dto.bedrooms ?? null } : {}),
          ...(dto.bathrooms !== undefined ? { bathrooms: dto.bathrooms ?? null } : {}),
          ...(dto.type !== undefined ? { type: dto.type } : {}),
          ...(dto.priceEgp !== undefined ? { priceEgp: dto.priceEgp } : {}),
          ...(dto.downPaymentEgp !== undefined ? { downPaymentEgp: dto.downPaymentEgp ?? null } : {}),
          ...(dto.status !== undefined ? { status: dto.status } : {}),
        },
      }),
    );
    await this.audit.log({
      tenantId: user.tenantId, actorType: 'USER', actorId: user.id,
      action: 'unit.updated', entity: 'unit', entityId: id,
      before: { status: unit.status, priceEgp: unit.priceEgp?.toString() }, after: dto, ip,
    });
    return updated;
  }

  /** Reserve a unit for a lead (booking step). */
  async reserve(id: string, dto: ReserveUnitDto, user: AuthUser, ip?: string) {
    const lead = await this.prisma.withTenant(user.tenantId, (tx) =>
      tx.lead.findFirst({ where: { id: dto.leadId, deletedAt: null } }),
    );
    if (!lead) throw new BadRequestException({ code: 'INVALID_LEAD', message: 'Lead not found' });

    const unit = await this.prisma.withTenant(user.tenantId, (tx) =>
      tx.unit.findFirst({ where: { id, deletedAt: null } }),
    );
    if (!unit) throw new NotFoundException({ code: 'UNIT_NOT_FOUND', message: 'Unit not found' });
    if (unit.status !== 'AVAILABLE') {
      throw new BadRequestException({
        code: 'UNIT_NOT_AVAILABLE',
        message: `Unit is currently ${unit.status === 'HELD' ? 'on hold' : unit.status.toLowerCase()}`,
      });
    }
    if (user.role === 'SALES' && lead.assignedSalesId !== user.id) {
      throw new ForbiddenException({ code: 'PERMISSION_DENIED', message: 'You can only reserve for your own leads' });
    }

    await this.prisma.withTenant(user.tenantId, async (tx) => {
      await tx.unit.update({
        where: { id },
        data: dto.hold ? { status: 'HELD', reservedByLeadId: lead.id } : { status: 'RESERVED', reservedByLeadId: lead.id },
      });
      await tx.leadActivity.create({
        data: { tenantId: user.tenantId, leadId: lead.id, userId: user.id, type: 'SITE_VISIT', after: { unitId: id, held: dto.hold } },
      });
    });
    await this.audit.log({
      tenantId: user.tenantId, actorType: 'USER', actorId: user.id,
      action: dto.hold ? 'unit.held' : 'unit.reserved', entity: 'unit', entityId: id,
      after: { leadId: lead.id }, ip,
    });
    return { ok: true as const };
  }

  async markSold(id: string, user: AuthUser, ip?: string) {
    const unit = await this.prisma.withTenant(user.tenantId, (tx) =>
      tx.unit.findFirst({ where: { id, deletedAt: null } }),
    );
    if (!unit) throw new NotFoundException({ code: 'UNIT_NOT_FOUND', message: 'Unit not found' });
    await this.prisma.withTenant(user.tenantId, (tx) =>
      tx.unit.update({
        where: { id },
        data: { status: 'SOLD', soldByLeadId: unit.reservedByLeadId },
      }),
    );
    await this.audit.log({
      tenantId: user.tenantId, actorType: 'USER', actorId: user.id,
      action: 'unit.sold', entity: 'unit', entityId: id, ip,
    });
    return { ok: true as const };
  }

  async remove(id: string, user: AuthUser, ip?: string) {
    const unit = await this.prisma.withTenant(user.tenantId, (tx) =>
      tx.unit.findFirst({ where: { id, deletedAt: null } }),
    );
    if (!unit) throw new NotFoundException({ code: 'UNIT_NOT_FOUND', message: 'Unit not found' });
    await this.prisma.withTenant(user.tenantId, (tx) =>
      tx.unit.update({ where: { id }, data: { deletedAt: new Date() } }),
    );
    await this.audit.log({
      tenantId: user.tenantId, actorType: 'USER', actorId: user.id,
      action: 'unit.deleted', entity: 'unit', entityId: id, ip,
    });
    return { ok: true as const };
  }
}
