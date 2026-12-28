import { Injectable } from '@nestjs/common';
import { OwnerPrismaService } from '../../common/owner-prisma.module';

/** In-app notifications written on behalf of the owner realm. */
@Injectable()
export class NotificationService {
  constructor(private readonly prisma: OwnerPrismaService) {}

  async notifyTenantAdmins(
    tenantId: string,
    type: string,
    title: string,
    body: string,
  ): Promise<void> {
    const admins = await this.prisma.user.findMany({
      where: { tenantId, role: 'COMPANY_ADMIN', status: 'ACTIVE' },
      select: { id: true },
    });
    if (admins.length === 0) return;
    await this.prisma.notification.createMany({
      data: admins.map((a) => ({
        audience: 'TENANT' as const,
        tenantId,
        userId: a.id,
        type: type as never,
        title,
        body,
      })),
    });
  }
}
