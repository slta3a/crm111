import { Body, Controller, Delete, Get, Param, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { GoalsService, GoalSchema } from './goals.service';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { CurrentUser, RequirePermissions, type AuthUser } from '../../common/decorators/auth.decorators';

@Controller('goals')
export class GoalsController {
  constructor(private readonly goals: GoalsService) {}

  @Get()
  @RequirePermissions('goals.view')
  list(@CurrentUser() user: AuthUser) {
    return this.goals.list(user);
  }

  @Get('progress')
  @RequirePermissions('goals.view')
  progress(@CurrentUser() user: AuthUser) {
    return this.goals.progress(user);
  }

  @Post()
  @RequirePermissions('goals.manage')
  create(
    @Body(new ZodValidationPipe(GoalSchema)) dto: unknown,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
  ) {
    return this.goals.create(dto as never, user, req.ip);
  }

  @Delete(':id')
  @RequirePermissions('goals.manage')
  remove(@Param('id') id: string, @CurrentUser() user: AuthUser, @Req() req: Request) {
    return this.goals.remove(id, user, req.ip);
  }
}
