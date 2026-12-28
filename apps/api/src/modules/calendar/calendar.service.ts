import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.module';
import { ScopeService } from '../../common/guards/scope.service';
import type { AuthUser } from '../../common/decorators/auth.decorators';
import type { CalendarQuerySchema, CreateEventSchema, UpdateEventSchema } from '../dto';
import type { z } from 'zod';

type CreateEventDto = z.infer<typeof CreateEventSchema>;
type UpdateEventDto = z.infer<typeof UpdateEventSchema>;
type CalendarQueryDto = z.infer<typeof CalendarQuerySchema>;

@Injectable()
export class CalendarService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scope: ScopeService,
  ) {}

  async list(query: CalendarQueryDto, user: AuthUser) {
    const scope = await this.scope.calendarScope(user);
    const where: Prisma.CalendarEventWhereInput = {
      ...scope,
      startsAt: { gte: new Date(query.from), lte: new Date(query.to) },
    };
    const events = await this.prisma.calendarEvent.findMany({
      where,
      include: {
        user: { select: { id: true, fullName: true } },
        lead: { select: { id: true, fullName: true } },
      },
      orderBy: { startsAt: 'asc' },
      take: 1000,
    });
    return {
      items: events.map((e) => ({
        id: e.id,
        title: e.title,
        type: e.type,
        startsAt: e.startsAt,
        endsAt: e.endsAt,
        location: e.location,
        notes: e.notes,
        reminderMinutes: e.reminderMinutes,
        userId: e.userId,
        userName: e.user.fullName,
        leadId: e.leadId,
        leadName: e.lead?.fullName ?? null,
      })),
    };
  }

  async create(dto: CreateEventDto, user: AuthUser) {
    const startsAt = new Date(dto.startsAt);
    const endsAt = new Date(dto.endsAt);
    if (endsAt <= startsAt) {
      throw new BadRequestException({ code: 'INVALID_RANGE', message: 'End time must be after start time' });
    }
    if (dto.leadId) {
      const lead = await this.prisma.withTenant(user.tenantId, (tx) =>
        tx.lead.findFirst({ where: { id: dto.leadId!, deletedAt: null } }),
      );
      if (!lead) throw new BadRequestException({ code: 'INVALID_LEAD', message: 'Lead not found' });
    }
    const event = await this.prisma.calendarEvent.create({
      data: {
        tenantId: user.tenantId,
        userId: user.id,
        leadId: dto.leadId ?? null,
        title: dto.title,
        type: dto.type,
        startsAt,
        endsAt,
        location: dto.location ?? null,
        notes: dto.notes ?? null,
        reminderMinutes: dto.reminderMinutes ?? null,
      },
    });
    return event;
  }

  async update(id: string, dto: UpdateEventDto, user: AuthUser) {
    const event = await this.prisma.calendarEvent.findFirst({ where: { id, tenantId: user.tenantId } });
    if (!event) throw new NotFoundException({ code: 'EVENT_NOT_FOUND', message: 'Event not found' });
    if (user.role !== 'COMPANY_ADMIN' && event.userId !== user.id) {
      // managers may update their team members' events
      const ids = await this.scope.visibleUserIds(user);
      if (!ids?.includes(event.userId)) {
        throw new NotFoundException({ code: 'EVENT_NOT_FOUND', message: 'Event not found' });
      }
    }
    return this.prisma.calendarEvent.update({
      where: { id },
      data: {
        ...(dto.title !== undefined ? { title: dto.title } : {}),
        ...(dto.type !== undefined ? { type: dto.type } : {}),
        ...(dto.startsAt !== undefined ? { startsAt: new Date(dto.startsAt) } : {}),
        ...(dto.endsAt !== undefined ? { endsAt: new Date(dto.endsAt) } : {}),
        ...(dto.location !== undefined ? { location: dto.location ?? null } : {}),
        ...(dto.notes !== undefined ? { notes: dto.notes ?? null } : {}),
      },
    });
  }

  async remove(id: string, user: AuthUser) {
    const event = await this.prisma.calendarEvent.findFirst({ where: { id, tenantId: user.tenantId } });
    if (!event) throw new NotFoundException({ code: 'EVENT_NOT_FOUND', message: 'Event not found' });
    if (user.role !== 'COMPANY_ADMIN' && event.userId !== user.id) {
      const ids = await this.scope.visibleUserIds(user);
      if (!ids?.includes(event.userId)) {
        throw new NotFoundException({ code: 'EVENT_NOT_FOUND', message: 'Event not found' });
      }
    }
    await this.prisma.calendarEvent.delete({ where: { id } });
    return { ok: true as const };
  }
}
