import { z } from 'zod';
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Request, Response } from 'express';
import { BillingService } from './billing.service';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import {
  AllowWhenInactive,
  CurrentUser,
  Public,
  RequirePermissions,
  type AuthUser,
} from '../../common/decorators/auth.decorators';

const PreviewSchema = z.object({
  planId: z.string().min(1),
  months: z.union([z.literal(1), z.literal(6), z.literal(12)]),
  users: z.coerce.number().int().min(1).max(10000).optional(),
});

const CreatePaymentSchema = z.object({
  planId: z.string().min(1),
  months: z.union([z.literal(1), z.literal(6), z.literal(12)]),
  referenceNumber: z.string().max(60).optional(),
});

@Controller('billing')
export class BillingController {
  constructor(private readonly billing: BillingService) {}

  @Public()
  @Get('plans')
  plans() {
    return this.billing.plans();
  }

  @Public()
  @Get('instapay')
  instapay() {
    return this.billing.instapayInstructions();
  }

  @Post('preview')
  @HttpCode(200)
  @AllowWhenInactive()
  @RequirePermissions('billing.view')
  preview(
    @Body(new ZodValidationPipe(PreviewSchema)) dto: unknown,
    @CurrentUser() user: AuthUser,
  ) {
    const { planId, months, users } = dto as { planId: string; months: 1 | 6 | 12; users?: number };
    return this.billing.preview(user.tenantId, planId, months, users ?? 1);
  }

  @Post('payments')
  @AllowWhenInactive()
  @RequirePermissions('billing.manage')
  @HttpCode(200)
  createPayment(
    @Body(new ZodValidationPipe(CreatePaymentSchema)) dto: unknown,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
  ) {
    const { planId, months, referenceNumber } = dto as { planId: string; months: 1 | 6 | 12; referenceNumber?: string };
    return this.billing.createPayment(user, { planId, months, referenceNumber }, req.ip);
  }

  @Post('payments/:id/receipt')
  @AllowWhenInactive()
  @RequirePermissions('billing.manage')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 10 * 1024 * 1024 } }))
  @HttpCode(200)
  uploadReceipt(
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
  ) {
    if (!file) {
      throw new BadRequestException({ code: 'FILE_REQUIRED', message: 'Attach the receipt image/PDF in the "file" field' });
    }
    return this.billing.uploadReceipt(id, file, user, req.ip);
  }

  @Get('payments')
  @AllowWhenInactive()
  @RequirePermissions('billing.view')
  payments(@CurrentUser() user: AuthUser, @Query('page') page?: string) {
    return this.billing.payments(user, Number(page) || 1);
  }

  @HttpCode(200)
  @Post('payments/:id/cancel')
  @AllowWhenInactive()
  @RequirePermissions('billing.manage')
  cancelPayment(@Param('id') id: string, @CurrentUser() user: AuthUser, @Req() req: Request) {
    return this.billing.cancelPayment(id, user, req.ip);
  }

  /** Authorized receipt download (tenant admin, own payment only). */
  @Get('payments/:id/receipts/:receiptId')
  @AllowWhenInactive()
  @RequirePermissions('billing.manage')
  async downloadReceipt(
    @Param('id') id: string,
    @Param('receiptId') receiptId: string,
    @CurrentUser() user: AuthUser,
    @Res() res: Response,
  ) {
    const { file, mimeType, originalName } = await this.billing.openReceipt(id, receiptId, user);
    res.setHeader('Content-Type', mimeType);
    res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(originalName)}"`);
    file.getStream().pipe(res);
  }

  @Get('subscription')
  @AllowWhenInactive()
  @RequirePermissions('billing.view')
  mySubscription(@CurrentUser() user: AuthUser) {
    return this.billing.mySubscription(user.tenantId);
  }
}
