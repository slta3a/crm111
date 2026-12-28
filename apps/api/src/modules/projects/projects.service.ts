import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.module';
import { AuditService } from '../../common/audit/audit.service';
import { StorageService } from '../../common/storage/storage.service';
import type { AuthUser } from '../../common/decorators/auth.decorators';
import type { CreateProjectSchema, UpdateProjectSchema } from '../dto';
import type { z } from 'zod';

type CreateProjectDto = z.infer<typeof CreateProjectSchema>;
type UpdateProjectDto = z.infer<typeof UpdateProjectSchema>;

@Injectable()
export class ProjectsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
  ) {}

  async list(user: AuthUser, q?: string) {
    const where: Prisma.ProjectWhereInput = {
      tenantId: user.tenantId,
      deletedAt: null,
      ...(q ? { name: { contains: q, mode: 'insensitive' } } : {}),
    };
    const projects = await this.prisma.project.findMany({
      where,
      include: { _count: { select: { units: { where: { deletedAt: null } } } } },
      orderBy: { createdAt: 'desc' },
    });
    // unit availability stats per project (RLS-scoped)
    const stats = await this.prisma.withTenant(user.tenantId, async (tx) => {
      const grouped = await tx.unit.groupBy({
        by: ['projectId', 'status'],
        where: { tenantId: user.tenantId, deletedAt: null },
        _count: { _all: true },
      });
      return grouped;
    });
    return {
      items: projects.map((p) => {
        const counts: Record<string, number> = { AVAILABLE: 0, RESERVED: 0, SOLD: 0, HELD: 0 };
        for (const g of stats) if (g.projectId === p.id) counts[g.status] = g._count._all;
        return {
          id: p.id,
          name: p.name,
          developer: p.developer,
          location: p.location,
          description: p.description,
          deliveryDate: p.deliveryDate,
          images: p.images ?? [],
          paymentPlans: p.paymentPlans ?? [],
          unitsTotal: p._count.units,
          ...counts,
        };
      }),
    };
  }

  async detail(id: string, user: AuthUser) {
    const project = await this.prisma.project.findFirst({
      where: { id, tenantId: user.tenantId, deletedAt: null },
    });
    if (!project) throw new NotFoundException({ code: 'PROJECT_NOT_FOUND', message: 'Project not found' });
    return project;
  }

  async create(dto: CreateProjectDto, user: AuthUser, ip?: string) {
    const project = await this.prisma.project.create({
      data: {
        tenantId: user.tenantId,
        name: dto.name,
        developer: dto.developer ?? null,
        location: dto.location ?? null,
        description: dto.description ?? null,
        deliveryDate: dto.deliveryDate ? new Date(dto.deliveryDate) : null,
        paymentPlans: (dto.paymentPlans ?? undefined) as Prisma.InputJsonValue | undefined,
        createdById: user.id,
      },
    });
    await this.audit.log({
      tenantId: user.tenantId, actorType: 'USER', actorId: user.id,
      action: 'project.created', entity: 'project', entityId: project.id,
      after: { name: dto.name }, ip,
    });
    return project;
  }

  async update(id: string, dto: UpdateProjectDto, user: AuthUser, ip?: string) {
    const project = await this.prisma.project.findFirst({ where: { id, tenantId: user.tenantId, deletedAt: null } });
    if (!project) throw new NotFoundException({ code: 'PROJECT_NOT_FOUND', message: 'Project not found' });
    const updated = await this.prisma.project.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name } : {}),
        ...(dto.developer !== undefined ? { developer: dto.developer ?? null } : {}),
        ...(dto.location !== undefined ? { location: dto.location ?? null } : {}),
        ...(dto.description !== undefined ? { description: dto.description ?? null } : {}),
        ...(dto.deliveryDate !== undefined ? { deliveryDate: dto.deliveryDate ? new Date(dto.deliveryDate) : null } : {}),
        ...(dto.paymentPlans !== undefined ? { paymentPlans: (dto.paymentPlans ?? undefined) as Prisma.InputJsonValue | undefined } : {}),
      },
    });
    await this.audit.log({
      tenantId: user.tenantId, actorType: 'USER', actorId: user.id,
      action: 'project.updated', entity: 'project', entityId: id, after: dto, ip,
    });
    return updated;
  }

  async remove(id: string, user: AuthUser, ip?: string) {
    const project = await this.prisma.project.findFirst({ where: { id, tenantId: user.tenantId, deletedAt: null } });
    if (!project) throw new NotFoundException({ code: 'PROJECT_NOT_FOUND', message: 'Project not found' });
    await this.prisma.project.update({ where: { id }, data: { deletedAt: new Date() } });
    await this.audit.log({
      tenantId: user.tenantId, actorType: 'USER', actorId: user.id,
      action: 'project.deleted', entity: 'project', entityId: id, ip,
    });
    return { ok: true as const };
  }

  async uploadImage(id: string, file: Express.Multer.File, user: AuthUser, ip?: string) {
    const project = await this.prisma.project.findFirst({ where: { id, tenantId: user.tenantId, deletedAt: null } });
    if (!project) throw new NotFoundException({ code: 'PROJECT_NOT_FOUND', message: 'Project not found' });
    const stored = await this.storage.save(user.tenantId, 'project', file);
    const images = Array.isArray(project.images) ? (project.images as unknown[]) : [];
    await this.prisma.project.update({
      where: { id },
      data: { images: [...images, { path: stored.path, caption: stored.originalName }] as Prisma.InputJsonValue },
    });
    await this.audit.log({
      tenantId: user.tenantId, actorType: 'USER', actorId: user.id,
      action: 'project.image_uploaded', entity: 'project', entityId: id, after: { path: stored.path }, ip,
    });
    return stored;
  }
}
