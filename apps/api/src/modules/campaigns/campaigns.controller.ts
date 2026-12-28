import { Body, Controller, Delete, Get, Param, Patch, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { CampaignsService } from './campaigns.service';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { CurrentUser, RequirePermissions, type AuthUser } from '../../common/decorators/auth.decorators';
import { CreateCampaignSchema, UpdateCampaignSchema } from '../dto';

@Controller('campaigns')
export class CampaignsController {
  constructor(private readonly campaigns: CampaignsService) {}

  @Get()
  @RequirePermissions('campaigns.view')
  list(@CurrentUser() user: AuthUser) {
    return this.campaigns.list(user);
  }

  @Post()
  @RequirePermissions('campaigns.manage')
  create(
    @Body(new ZodValidationPipe(CreateCampaignSchema)) dto: unknown,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
  ) {
    return this.campaigns.create(dto as never, user, req.ip);
  }

  @Patch(':id')
  @RequirePermissions('campaigns.manage')
  update(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(UpdateCampaignSchema)) dto: unknown,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
  ) {
    return this.campaigns.update(id, dto as never, user, req.ip);
  }

  @Delete(':id')
  @RequirePermissions('campaigns.manage')
  remove(@Param('id') id: string, @CurrentUser() user: AuthUser, @Req() req: Request) {
    return this.campaigns.remove(id, user, req.ip);
  }
}
