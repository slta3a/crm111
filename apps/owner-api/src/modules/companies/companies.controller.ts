import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query, Req, Res } from '@nestjs/common';
import { z } from 'zod';
import type { Request, Response } from 'express';
import { CompaniesService } from './companies.service';
import { CurrentOwner, OwnerUser } from '../../common/owner-auth.guard';

const StatusSchema = z.object({
  status: z.enum(['ACTIVE', 'SUSPENDED']),
});

@Controller('companies')
export class CompaniesController {
  constructor(private readonly companies: CompaniesService) {}

  @Get()
  list(
    @Query('status') status?: 'TRIAL' | 'ACTIVE' | 'SUSPENDED' | 'EXPIRED' | 'ALL',
    @Query('q') q?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.companies.list({
      status,
      q,
      page: page ? Number(page) : undefined,
      pageSize: pageSize ? Number(pageSize) : undefined,
    });
  }

  @Get(':id')
  detail(@Param('id') id: string) {
    return this.companies.detail(id);
  }

  @HttpCode(200)
  @Post(':id/status')
  setStatus(
    @Param('id') id: string,
    @Body() body: unknown,
    @CurrentOwner() owner: OwnerUser,
    @Req() req: Request,
  ) {
    const parsed = StatusSchema.safeParse(body);
    if (!parsed.success) {
      return { error: 'VALIDATION_ERROR' as const };
    }
    return this.companies.setStatus(id, parsed.data.status, owner, req.ip);
  }
}
