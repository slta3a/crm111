import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { SupportService, CreateTicketSchema, TicketReplySchema } from './support.service';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { AllowWhenInactive, CurrentUser, RequirePermissions, type AuthUser } from '../../common/decorators/auth.decorators';

@Controller('support')
export class SupportController {
  constructor(private readonly support: SupportService) {}

  @Get('tickets')
  @AllowWhenInactive()
  @RequirePermissions('support.view')
  list(@CurrentUser() user: AuthUser) {
    return this.support.list(user);
  }

  @Post('tickets')
  @AllowWhenInactive()
  @RequirePermissions('support.create')
  create(
    @Body(new ZodValidationPipe(CreateTicketSchema)) dto: unknown,
    @CurrentUser() user: AuthUser,
  ) {
    return this.support.create(dto as never, user);
  }

  @Get('tickets/:id')
  @AllowWhenInactive()
  @RequirePermissions('support.view')
  detail(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.support.detail(id, user);
  }

  @HttpCode(200)
  @Post('tickets/:id/reply')
  @AllowWhenInactive()
  @RequirePermissions('support.view')
  reply(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(TicketReplySchema)) dto: unknown,
    @CurrentUser() user: AuthUser,
  ) {
    return this.support.reply(id, dto as never, user);
  }

  @HttpCode(200)
  @Post('tickets/:id/close')
  @AllowWhenInactive()
  @RequirePermissions('support.view')
  close(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.support.close(id, user);
  }
}
