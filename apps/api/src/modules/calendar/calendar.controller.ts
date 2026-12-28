import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { CalendarService } from './calendar.service';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { CurrentUser, RequirePermissions, type AuthUser } from '../../common/decorators/auth.decorators';
import { CalendarQuerySchema, CreateEventSchema, UpdateEventSchema } from '../dto';

@Controller('calendar')
export class CalendarController {
  constructor(private readonly calendar: CalendarService) {}

  @Get()
  @RequirePermissions('calendar.view')
  list(@Query(new ZodValidationPipe(CalendarQuerySchema)) query: unknown, @CurrentUser() user: AuthUser) {
    return this.calendar.list(query as never, user);
  }

  @Post()
  @RequirePermissions('calendar.create')
  create(@Body(new ZodValidationPipe(CreateEventSchema)) dto: unknown, @CurrentUser() user: AuthUser) {
    return this.calendar.create(dto as never, user);
  }

  @Patch(':id')
  @RequirePermissions('calendar.update')
  update(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(UpdateEventSchema)) dto: unknown,
    @CurrentUser() user: AuthUser,
  ) {
    return this.calendar.update(id, dto as never, user);
  }

  @Delete(':id')
  @RequirePermissions('calendar.delete')
  remove(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.calendar.remove(id, user);
  }
}
