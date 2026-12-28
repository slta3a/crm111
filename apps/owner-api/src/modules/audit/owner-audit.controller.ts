import { Controller, Get, Query } from '@nestjs/common';
import { OwnerPrismaService } from '../../common/owner-prisma.module';

@Controller('audit')
export class OwnerAuditController {
  constructor(private readonly prisma: OwnerPrismaService) {}

  /** Owner operations + platform events (tenantId null = platform level). */
  @Get()
  list(@Query('page') page?: string, @Query('pageSize') pageSize?: string) {
    const p = Number(page) || 1;
    const size = Math.min(Number(pageSize) || 30, 100);
    return this.prisma.$transaction([
      this.prisma.auditLog.findMany({
        where: { actorType: 'OWNER' },
        orderBy: { createdAt: 'desc' },
        skip: (p - 1) * size,
        take: size,
      }),
      this.prisma.auditLog.count({ where: { actorType: 'OWNER' } }),
    ]).then(([items, total]) => ({ items, total, page: p, pageSize: size }));
  }
}
