import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { PipelineService } from './pipeline.service';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { CurrentUser, RequirePermissions, type AuthUser } from '../../common/decorators/auth.decorators';
import { CreateDealSchema, MoveDealSchema, UpdateDealSchema } from '../dto';

@Controller('pipeline')
export class PipelineController {
  constructor(private readonly pipeline: PipelineService) {}

  @Get()
  @RequirePermissions('pipeline.view')
  board(@CurrentUser() user: AuthUser) {
    return this.pipeline.board(user);
  }

  @Post()
  @RequirePermissions('pipeline.manage')
  create(
    @Body(new ZodValidationPipe(CreateDealSchema)) dto: unknown,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
  ) {
    return this.pipeline.create(dto as never, user, req.ip);
  }

  @Patch(':id')
  @RequirePermissions('pipeline.manage')
  update(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(UpdateDealSchema)) dto: unknown,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
  ) {
    return this.pipeline.update(id, dto as never, user, req.ip);
  }

  @HttpCode(200)
  @Post(':id/stage')
  @RequirePermissions('pipeline.manage')
  moveStage(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(MoveDealSchema)) dto: unknown,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
  ) {
    return this.pipeline.moveStage(id, dto as never, user, req.ip);
  }

  @Delete(':id')
  @RequirePermissions('pipeline.manage')
  remove(@Param('id') id: string, @CurrentUser() user: AuthUser, @Req() req: Request) {
    return this.pipeline.remove(id, user, req.ip);
  }
}
