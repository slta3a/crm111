import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { DEAL_STAGES, type DealStage } from '@insent/shared';
import { PrismaService } from '../../common/prisma/prisma.module';
import { ScopeService } from '../../common/guards/scope.service';
import { AuditService } from '../../common/audit/audit.service';
import type { AuthUser } from '../../common/decorators/auth.decorators';
import type { CreateDealSchema, MoveDealSchema, UpdateDealSchema } from '../dto';
import type { z } from 'zod';

type CreateDealDto = z.infer<typeof CreateDealSchema>;
type UpdateDealDto = z.infer<typeof UpdateDealSchema>;
type MoveDealDto = z.infer<typeof MoveDealSchema>;

@Injectable()
export class PipelineService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scope: ScopeService,
    private readonly audit: AuditService,
  ) {}

  /** All deals grouped by stage + pipeline value summary (role-scoped). */
  async board(user: AuthUser) {
    const scope = await this.scope.dealScope(user);
    const deals = await this.prisma.deal.findMany({
      where: { ...scope, deletedAt: null },
      include: {
        lead: { select: { id: true, fullName: true } },
        project: { select: { id: true, name: true } },
        unit: { select: { id: true, code: true } },
        salesUser: { select: { id: true, fullName: true } },
      },
      orderBy: { stageChangedAt: 'desc' },
    });

    const columns = Object.fromEntries(DEAL_STAGES.map((s) => [s, []])) as unknown as Record<DealStage, unknown[]>;
    for (const d of deals) {
      columns[d.stage].push({
        id: d.id,
        title: d.title,
        valueEgp: Number(d.valueEgp),
        probability: d.probability,
        expectedCloseAt: d.expectedCloseAt,
        stage: d.stage,
        stageChangedAt: d.stageChangedAt,
        lostReason: d.lostReason,
        leadId: d.leadId,
        leadName: d.lead?.fullName ?? null,
        projectId: d.projectId,
        projectName: d.project?.name ?? null,
        unitId: d.unitId,
        unitCode: d.unit?.code ?? null,
        salesUserId: d.salesUserId,
        salesUserName: d.salesUser.fullName,
      });
    }

    const open = deals.filter((d) => d.stage !== 'WON' && d.stage !== 'LOST');
    const won = deals.filter((d) => d.stage === 'WON');
    const lost = deals.filter((d) => d.stage === 'LOST');
    const sum = (arr: typeof deals) => arr.reduce((s, d) => s + Number(d.valueEgp), 0);

    return {
      columns,
      summary: {
        openCount: open.length,
        openValueEgp: sum(open),
        weightedValueEgp: open.reduce((s, d) => s + (Number(d.valueEgp) * d.probability) / 100, 0),
        wonCount: won.length,
        wonValueEgp: sum(won),
        lostCount: lost.length,
        lostValueEgp: sum(lost),
      },
    };
  }

  async create(dto: CreateDealDto, user: AuthUser, ip?: string) {
    if (dto.leadId) {
      const lead = await this.prisma.withTenant(user.tenantId, (tx) =>
        tx.lead.findFirst({ where: { id: dto.leadId!, deletedAt: null } }),
      );
      if (!lead) throw new BadRequestException({ code: 'INVALID_LEAD', message: 'Lead not found' });
    }
    const deal = await this.prisma.deal.create({
      data: {
        tenantId: user.tenantId,
        title: dto.title,
        leadId: dto.leadId ?? null,
        projectId: dto.projectId ?? null,
        unitId: dto.unitId ?? null,
        valueEgp: dto.valueEgp,
        stage: dto.stage,
        probability: dto.probability,
        expectedCloseAt: dto.expectedCloseAt ? new Date(dto.expectedCloseAt) : null,
        salesUserId: dto.salesUserId,
      },
    });
    await this.audit.log({
      tenantId: user.tenantId, actorType: 'USER', actorId: user.id,
      action: 'deal.created', entity: 'deal', entityId: deal.id,
      after: { title: dto.title, valueEgp: dto.valueEgp, stage: dto.stage }, ip,
    });
    return deal;
  }

  async update(id: string, dto: UpdateDealDto, user: AuthUser, ip?: string) {
    await this.getScopedDealOrThrow(id, user);
    const updated = await this.prisma.deal.update({
      where: { id },
      data: {
        ...(dto.title !== undefined ? { title: dto.title } : {}),
        ...(dto.valueEgp !== undefined ? { valueEgp: dto.valueEgp } : {}),
        ...(dto.probability !== undefined ? { probability: dto.probability } : {}),
        ...(dto.expectedCloseAt !== undefined ? { expectedCloseAt: dto.expectedCloseAt ? new Date(dto.expectedCloseAt) : null } : {}),
        ...(dto.salesUserId !== undefined ? { salesUserId: dto.salesUserId } : {}),
        ...(dto.lostReason !== undefined ? { lostReason: dto.lostReason ?? null } : {}),
      },
    });
    await this.audit.log({
      tenantId: user.tenantId, actorType: 'USER', actorId: user.id,
      action: 'deal.updated', entity: 'deal', entityId: id, after: dto, ip,
    });
    return updated;
  }

  /** Stage move — recorded in the audit log and lead activity. */
  async moveStage(id: string, dto: MoveDealDto, user: AuthUser, ip?: string) {
    const deal = await this.getScopedDealOrThrow(id, user);
    if (deal.stage === dto.stage) return deal;

    const updated = await this.prisma.deal.update({
      where: { id },
      data: {
        stage: dto.stage,
        stageChangedAt: new Date(),
        probability: dto.stage === 'WON' ? 100 : dto.stage === 'LOST' ? 0 : deal.probability,
        ...(dto.stage === 'LOST' && dto.lostReason ? { lostReason: dto.lostReason } : {}),
      },
    });

    if (deal.leadId) {
      await this.prisma.withTenant(user.tenantId, (tx) =>
        tx.leadActivity.create({
          data: {
            tenantId: user.tenantId, leadId: deal.leadId!, userId: user.id,
            type: 'UPDATED',
            before: { dealStage: deal.stage }, after: { dealStage: dto.stage },
          },
        }),
      );
    }
    await this.audit.log({
      tenantId: user.tenantId, actorType: 'USER', actorId: user.id,
      action: 'deal.stage_changed', entity: 'deal', entityId: id,
      before: { stage: deal.stage }, after: { stage: dto.stage }, ip,
    });
    return updated;
  }

  async remove(id: string, user: AuthUser, ip?: string) {
    await this.getScopedDealOrThrow(id, user);
    await this.prisma.deal.update({ where: { id }, data: { deletedAt: new Date() } });
    await this.audit.log({
      tenantId: user.tenantId, actorType: 'USER', actorId: user.id,
      action: 'deal.deleted', entity: 'deal', entityId: id, ip,
    });
    return { ok: true as const };
  }

  private async getScopedDealOrThrow(id: string, user: AuthUser) {
    const deal = await this.prisma.deal.findFirst({ where: { id, tenantId: user.tenantId, deletedAt: null } });
    if (!deal) throw new NotFoundException({ code: 'DEAL_NOT_FOUND', message: 'Deal not found' });
    const ids = await this.scope.visibleUserIds(user);
    if (ids && !ids.includes(deal.salesUserId)) {
      throw new NotFoundException({ code: 'DEAL_NOT_FOUND', message: 'Deal not found' });
    }
    return deal;
  }
}
