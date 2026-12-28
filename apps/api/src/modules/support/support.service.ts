import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { z } from 'zod';
import { PrismaService } from '../../common/prisma/prisma.module';
import type { AuthUser } from '../../common/decorators/auth.decorators';

export const CreateTicketSchema = z.object({
  subject: z.string().min(2).max(200),
  message: z.string().min(2).max(4000),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).default('MEDIUM'),
});

export const TicketReplySchema = z.object({
  message: z.string().min(1).max(4000),
});

@Injectable()
export class SupportService {
  constructor(private readonly prisma: PrismaService) {}

  async list(user: AuthUser) {
    const tickets = await this.prisma.supportTicket.findMany({
      where: { tenantId: user.tenantId },
      include: { _count: { select: { messages: true } } },
      orderBy: { createdAt: 'desc' },
    });
    return {
      items: tickets.map((t) => ({
        id: t.id,
        subject: t.subject,
        status: t.status,
        priority: t.priority,
        messagesCount: t._count.messages,
        createdAt: t.createdAt,
        updatedAt: t.updatedAt,
      })),
    };
  }

  async detail(id: string, user: AuthUser) {
    const ticket = await this.prisma.supportTicket.findFirst({
      where: { id, tenantId: user.tenantId },
      include: {
        messages: { orderBy: { createdAt: 'asc' } },
      },
    });
    if (!ticket) throw new NotFoundException({ code: 'TICKET_NOT_FOUND', message: 'Ticket not found' });
    return {
      id: ticket.id,
      subject: ticket.subject,
      status: ticket.status,
      priority: ticket.priority,
      messages: ticket.messages.map((m) => ({
        id: m.id,
        body: m.body,
        isStaffReply: m.isStaffReply,
        createdAt: m.createdAt,
      })),
    };
  }

  async create(dto: z.infer<typeof CreateTicketSchema>, user: AuthUser) {
    const ticket = await this.prisma.supportTicket.create({
      data: {
        tenantId: user.tenantId,
        userId: user.id,
        subject: dto.subject,
        priority: dto.priority,
        messages: { create: { userId: user.id, body: dto.message } },
      },
    });
    return ticket;
  }

  async reply(id: string, dto: z.infer<typeof TicketReplySchema>, user: AuthUser) {
    const ticket = await this.prisma.supportTicket.findFirst({ where: { id, tenantId: user.tenantId } });
    if (!ticket) throw new NotFoundException({ code: 'TICKET_NOT_FOUND', message: 'Ticket not found' });
    if (ticket.status === 'CLOSED') {
      throw new BadRequestException({ code: 'TICKET_CLOSED', message: 'This ticket is closed' });
    }
    const message = await this.prisma.ticketMessage.create({
      data: { ticketId: id, userId: user.id, body: dto.message },
    });
    await this.prisma.supportTicket.update({
      where: { id },
      data: { status: 'IN_PROGRESS', updatedAt: new Date() },
    });
    return message;
  }

  async close(id: string, user: AuthUser) {
    const ticket = await this.prisma.supportTicket.findFirst({ where: { id, tenantId: user.tenantId } });
    if (!ticket) throw new NotFoundException({ code: 'TICKET_NOT_FOUND', message: 'Ticket not found' });
    await this.prisma.supportTicket.update({ where: { id }, data: { status: 'CLOSED' } });
    return { ok: true as const };
  }
}
