import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { AutomationService, AutomationRuleSchema } from './automation.service';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { CurrentUser, RequirePermissions, type AuthUser } from '../../common/decorators/auth.decorators';

@Controller('automations')
export class AutomationsController {
  constructor(private readonly automations: AutomationService) {}

  @Get()
  @RequirePermissions('automations.view')
  list(@CurrentUser() user: AuthUser) {
    return this.automations.list(user);
  }

  @Post()
  @RequirePermissions('automations.manage')
  create(
    @Body(new ZodValidationPipe(AutomationRuleSchema)) dto: unknown,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
  ) {
    return this.automations.create(dto as never, user, req.ip);
  }

  @Patch(':id')
  @RequirePermissions('automations.manage')
  update(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(AutomationRuleSchema.partial())) dto: unknown,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
  ) {
    return this.automations.update(id, dto as never, user, req.ip);
  }

  @Delete(':id')
  @RequirePermissions('automations.manage')
  remove(@Param('id') id: string, @CurrentUser() user: AuthUser, @Req() req: Request) {
    return this.automations.remove(id, user, req.ip);
  }

  @Get(':id/executions')
  @RequirePermissions('automations.view')
  executions(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Query('page') page?: string,
  ) {
    return this.automations.executions(id, user, Number(page) || 1);
  }
}
