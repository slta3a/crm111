import { BadRequestException, Body, Controller, Get, HttpCode, Param, Post, Query, Req, Res } from '@nestjs/common';
import { z } from 'zod';
import type { Request, Response } from 'express';
import { PaymentsService } from './payments.service';
import { CurrentOwner, OwnerUser } from '../../common/owner-auth.guard';

const RejectSchema = z.object({ reason: z.string().min(3).max(300) });

@Controller('payments')
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @Get()
  queue(
    @Query('status') status?: 'PENDING' | 'UNDER_REVIEW' | 'APPROVED' | 'REJECTED' | 'CANCELLED' | 'ALL',
    @Query('page') page?: string,
  ) {
    return this.payments.queue(status ?? 'PENDING', Number(page) || 1);
  }

  @Get(':id')
  detail(@Param('id') id: string) {
    return this.payments.detail(id);
  }

  @Get(':id/receipt')
  async receipt(
    @Param('id') id: string,
    @Query('receiptId') receiptId: string,
    @Res() res: Response,
  ) {
    const { file, mimeType } = await this.payments.openReceipt(id, receiptId);
    res.setHeader('Content-Type', mimeType);
    file.getStream().pipe(res);
  }

  @HttpCode(200)
  @Post(':id/approve')
  approve(@Param('id') id: string, @CurrentOwner() owner: OwnerUser, @Req() req: Request) {
    return this.payments.approve(id, owner, req.ip);
  }

  @HttpCode(200)
  @Post(':id/reject')
  reject(
    @Param('id') id: string,
    @Body() body: unknown,
    @CurrentOwner() owner: OwnerUser,
    @Req() req: Request,
  ) {
    const parsed = RejectSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'A rejection reason is required',
      });
    }
    return this.payments.reject(id, parsed.data.reason, owner, req.ip);
  }
}
