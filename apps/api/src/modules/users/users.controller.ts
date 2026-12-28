import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { UsersService, CreateUserSchema, UpdateUserSchema, WhatsAppConnectionSchema } from './users.service';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { CurrentUser, RequireAnyPermissions, RequirePermissions, type AuthUser } from '../../common/decorators/auth.decorators';

@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @RequirePermissions('team.view')
  list(@CurrentUser() user: AuthUser) {
    return this.users.list(user);
  }

  @Post()
  @RequirePermissions('team.create.sales')
  create(
    @Body(new ZodValidationPipe(CreateUserSchema)) dto: unknown,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
  ) {
    return this.users.create(dto as never, user, req.ip);
  }

  @Patch(':id')
  @RequireAnyPermissions('team.manage', 'team.create.sales')
  update(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(UpdateUserSchema)) dto: unknown,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
  ) {
    return this.users.update(id, dto as never, user, req.ip);
  }

  @Get(':id/performance')
  performance(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.users.performance(id, user);
  }

  @HttpCode(200)
  @Post(':id/whatsapp')
  setWhatsApp(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(WhatsAppConnectionSchema)) dto: unknown,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
  ) {
    return this.users.setWhatsAppConnection(id, dto as never, user, req.ip);
  }

  @HttpCode(200)
  @Delete(':id/whatsapp')
  disconnectWhatsApp(@Param('id') id: string, @CurrentUser() user: AuthUser, @Req() req: Request) {
    return this.users.disconnectWhatsApp(id, user, req.ip);
  }
}
