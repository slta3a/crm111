import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { TasksService } from './tasks.service';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { CurrentUser, RequirePermissions, type AuthUser } from '../../common/decorators/auth.decorators';
import { CreateTaskSchema, TaskQuerySchema, UpdateTaskSchema } from '../dto';

@Controller('tasks')
export class TasksController {
  constructor(private readonly tasks: TasksService) {}

  @Get()
  @RequirePermissions('tasks.view')
  list(@Query(new ZodValidationPipe(TaskQuerySchema)) query: unknown, @CurrentUser() user: AuthUser) {
    return this.tasks.list(query as never, user);
  }

  @Post()
  @RequirePermissions('tasks.create')
  create(
    @Body(new ZodValidationPipe(CreateTaskSchema)) dto: unknown,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
  ) {
    return this.tasks.create(dto as never, user, req.ip);
  }

  @Patch(':id')
  @RequirePermissions('tasks.update')
  update(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(UpdateTaskSchema)) dto: unknown,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
  ) {
    return this.tasks.update(id, dto as never, user, req.ip);
  }

  @HttpCode(200)
  @Post(':id/complete')
  @RequirePermissions('tasks.complete')
  complete(@Param('id') id: string, @CurrentUser() user: AuthUser, @Req() req: Request) {
    return this.tasks.complete(id, user, req.ip);
  }
}
