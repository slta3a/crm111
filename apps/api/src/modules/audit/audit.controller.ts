import { Controller, Get, Query } from '@nestjs/common';
import { z } from 'zod';
import { AuditService } from '../../common/audit/audit.service';
import { PrismaService } from '../../common/prisma/prisma.module';
import { ScopeService } from '../../common/guards/scope.service';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { CurrentUser, RequirePermissions, type AuthUser } from '../../common/decorators/auth.decorators';

const AuditQuery = z.object({
  entity: z.string().optional(),
  entityId: z.string().optional(),
  action: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(30),
});

@Controller('audit')
export class AuditController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly scope: ScopeService,
  ) {}

  /**
   * Role-scoped activity log:
   *   SALES   → own actions only
   *   MANAGER → their team's actions
   *   ADMIN   → company-wide
   */
  @Get()
  @RequirePermissions('audit.view')
  async list(
    @Query(new ZodValidationPipe(AuditQuery)) query: unknown,
    @CurrentUser() user: AuthUser,
  ) {
    const { entity, entityId, action, page, pageSize } = query as {
      entity?: string; entityId?: string; action?: string; page: number; pageSize: number;
    };
    const scope = await this.scope.auditScope(user);
    const where = {
      ...scope,
      ...(entity ? { entity } : {}),
      ...(entityId ? { entityId } : {}),
      ...(action ? { action } : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.auditLog.count({ where }),
    ]);
    return { items, total, page, pageSize };
  }

  /** Tamper-evidence check for the visible scope. */
  @Get('verify')
  @RequirePermissions('audit.view')
  async verify(@CurrentUser() user: AuthUser) {
    const scope = await this.scope.auditScope(user);
    return this.audit.verifyChain(scope);
  }
}
