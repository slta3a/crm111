import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.module';
import { AuditService } from '../../common/audit/audit.service';
import type { AuthUser } from '../../common/decorators/auth.decorators';
import type { CreateCampaignSchema, UpdateCampaignSchema } from '../dto';
import type { z } from 'zod';

type CreateCampaignDto = z.infer<typeof CreateCampaignSchema>;
type UpdateCampaignDto = z.infer<typeof UpdateCampaignSchema>;

@Injectable()
export class CampaignsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(user: AuthUser) {
    const campaigns = await this.prisma.campaign.findMany({
      where: { tenantId: user.tenantId },
      include: { source: { select: { key: true, nameAr: true, nameEn: true } }, _count: { select: { leads: true } } },
      orderBy: { createdAt: 'desc' },
    });

    // per-campaign lead performance (RLS-scoped)
    const perf = await this.prisma.withTenant(user.tenantId, async (tx) => {
      const grouped = await tx.lead.groupBy({
        by: ['campaignId', 'status'],
        where: { tenantId: user.tenantId, deletedAt: null, campaignId: { not: null } },
        _count: { _all: true },
      });
      return grouped;
    });

    return {
      items: campaigns.map((c) => {
        const rows = perf.filter((g) => g.campaignId === c.id);
        const total = rows.reduce((s, r) => s + r._count._all, 0);
        const bookings = rows.filter((r) => r.status === 'BOOKING' || r.status === 'CONTRACT').reduce((s, r) => s + r._count._all, 0);
        const rejected = rows.filter((r) => r.status === 'REJECTED' || r.status === 'UNQUALIFIED').reduce((s, r) => s + r._count._all, 0);
        return {
          id: c.id,
          name: c.name,
          status: c.status,
          sourceKey: c.source.key,
          sourceName: c.source.nameAr,
          externalRef: c.externalRef,
          meta: c.meta,
          createdAt: c.createdAt,
          leadsTotal: c._count.leads,
          leadsInPeriod: total,
          bookings,
          rejected,
          conversionRate: total > 0 ? Math.round((bookings / total) * 1000) / 10 : 0,
        };
      }),
    };
  }

  async create(dto: CreateCampaignDto, user: AuthUser, ip?: string) {
    const source = await this.prisma.leadSource.findFirst({
      where: { id: dto.sourceId, tenantId: user.tenantId },
    });
    if (!source) throw new BadRequestException({ code: 'INVALID_SOURCE', message: 'Lead source not found' });
    const campaign = await this.prisma.campaign.create({
      data: {
        tenantId: user.tenantId,
        name: dto.name,
        sourceId: dto.sourceId,
        externalRef: dto.externalRef ?? null,
        meta: (dto.meta ?? undefined) as never,
      },
    });
    await this.audit.log({
      tenantId: user.tenantId, actorType: 'USER', actorId: user.id,
      action: 'campaign.created', entity: 'campaign', entityId: campaign.id,
      after: { name: dto.name }, ip,
    });
    return campaign;
  }

  async update(id: string, dto: UpdateCampaignDto, user: AuthUser, ip?: string) {
    const campaign = await this.prisma.campaign.findFirst({ where: { id, tenantId: user.tenantId } });
    if (!campaign) throw new NotFoundException({ code: 'CAMPAIGN_NOT_FOUND', message: 'Campaign not found' });
    const updated = await this.prisma.campaign.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name } : {}),
        ...(dto.status !== undefined ? { status: dto.status } : {}),
        ...(dto.externalRef !== undefined ? { externalRef: dto.externalRef ?? null } : {}),
      },
    });
    await this.audit.log({
      tenantId: user.tenantId, actorType: 'USER', actorId: user.id,
      action: 'campaign.updated', entity: 'campaign', entityId: id, after: dto, ip,
    });
    return updated;
  }

  async remove(id: string, user: AuthUser, ip?: string) {
    const campaign = await this.prisma.campaign.findFirst({ where: { id, tenantId: user.tenantId } });
    if (!campaign) throw new NotFoundException({ code: 'CAMPAIGN_NOT_FOUND', message: 'Campaign not found' });
    await this.prisma.campaign.delete({ where: { id } });
    await this.audit.log({
      tenantId: user.tenantId, actorType: 'USER', actorId: user.id,
      action: 'campaign.deleted', entity: 'campaign', entityId: id, ip,
    });
    return { ok: true as const };
  }
}
