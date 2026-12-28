import { BadRequestException, Body, Controller, Get, HttpCode, Param, Patch, Post, Req, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Request } from 'express';
import { z } from 'zod';
import {
  TenantsService,
  UpdateTenantSchema,
  UpdateDistributionSchema,
  NotificationPrefsSchema,
} from './tenants.service';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { AllowWhenInactive, CurrentUser, RequirePermissions, type AuthUser } from '../../common/decorators/auth.decorators';

const ChangeEmailSchema = z.object({
  email: z.string().email(),
  currentPassword: z.string().min(1),
});

@Controller('tenants')
export class TenantsController {
  constructor(private readonly tenants: TenantsService) {}

  @Get('me')
  @RequirePermissions('billing.view')
  profile(@CurrentUser() user: AuthUser) {
    return this.tenants.profile(user);
  }

  @Patch('me')
  @RequirePermissions('settings.manage')
  update(
    @Body(new ZodValidationPipe(UpdateTenantSchema)) dto: unknown,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
  ) {
    return this.tenants.update(dto as never, user, req.ip);
  }

  @Post('me/logo')
  @RequirePermissions('settings.manage')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } }))
  uploadLogo(
    @UploadedFile() file: Express.Multer.File | undefined,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
  ) {
    if (!file) throw new BadRequestException({ code: 'FILE_REQUIRED', message: 'Attach a logo image' });
    return this.tenants.uploadLogo(file, user, req.ip);
  }

  // ------------------------------------------------------------ distribution

  @Get('me/distribution')
  @RequirePermissions('leads.view')
  getDistribution(@CurrentUser() user: AuthUser) {
    return this.tenants.getDistribution(user);
  }

  @Patch('me/distribution')
  @RequirePermissions('settings.manage')
  updateDistribution(
    @Body(new ZodValidationPipe(UpdateDistributionSchema)) dto: unknown,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
  ) {
    return this.tenants.updateDistribution(dto as never, user, req.ip);
  }

  // ------------------------------------------------------------ user prefs

  @Get('me/notifications')
  @AllowWhenInactive()
  notificationPrefs(@CurrentUser() user: AuthUser) {
    return this.tenants.getNotificationPrefs(user);
  }

  @Patch('me/notifications')
  @AllowWhenInactive()
  updateNotificationPrefs(
    @Body(new ZodValidationPipe(NotificationPrefsSchema)) dto: unknown,
    @CurrentUser() user: AuthUser,
  ) {
    return this.tenants.updateNotificationPrefs(dto as never, user);
  }

  @HttpCode(200)
  @Post('me/change-email')
  @AllowWhenInactive()
  changeEmail(
    @Body(new ZodValidationPipe(ChangeEmailSchema)) dto: unknown,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
  ) {
    const { email, currentPassword } = dto as { email: string; currentPassword: string };
    return this.tenants.changeEmail(email, currentPassword, user, req.ip);
  }
}
