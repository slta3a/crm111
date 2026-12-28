import { Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { NotificationService } from '../../common/notifications/notification.service';
import { PrismaService } from '../../common/prisma/prisma.module';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { AllowWhenInactive, CurrentUser, RequirePermissions, type AuthUser } from '../../common/decorators/auth.decorators';

const ListQuery = z.object({
  unreadOnly: z.enum(['true', 'false']).default('false'),
  page: z.coerce.number().int().min(1).default(1),
});

@Controller('notifications')
export class NotificationsController {
  constructor(
    private readonly notifications: NotificationService,
    private readonly prisma: PrismaService,
  ) {}

  @Get()
  @AllowWhenInactive()
  list(
    @Query(new ZodValidationPipe(ListQuery)) query: unknown,
    @CurrentUser() user: AuthUser,
  ) {
    const { unreadOnly, page } = query as { unreadOnly: 'true' | 'false'; page: number };
    const where = { userId: user.id, ...(unreadOnly === 'true' ? { readAt: null } : {}) };
    return Promise.all([
      this.notifications.list(where, page),
      this.notifications.unreadCount({ userId: user.id }),
    ]).then(([items, unread]) => ({ items, unread, page }));
  }

  @HttpCode(200)
  @Post(':id/read')
  @AllowWhenInactive()
  async markRead(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    await this.prisma.notification.updateMany({
      where: { id, userId: user.id },
      data: { readAt: new Date() },
    });
    return { ok: true as const };
  }

  @HttpCode(200)
  @Post('read-all')
  @AllowWhenInactive()
  async markAllRead(@CurrentUser() user: AuthUser) {
    await this.prisma.notification.updateMany({
      where: { userId: user.id, readAt: null },
      data: { readAt: new Date() },
    });
    return { ok: true as const };
  }
}
