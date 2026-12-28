import { Controller, Get, Query } from '@nestjs/common';
import { ReportsService, ReportQuerySchema } from './reports.service';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { CurrentUser, RequirePermissions, type AuthUser } from '../../common/decorators/auth.decorators';

@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get('dashboard')
  @RequirePermissions('reports.view')
  dashboard(@Query(new ZodValidationPipe(ReportQuerySchema)) query: unknown, @CurrentUser() user: AuthUser) {
    return this.reports.dashboard(query as never, user);
  }

  @Get('sources')
  @RequirePermissions('analytics.view')
  sources(@Query(new ZodValidationPipe(ReportQuerySchema)) query: unknown, @CurrentUser() user: AuthUser) {
    return this.reports.sourceAnalytics(query as never, user);
  }

  @Get('performance')
  @RequirePermissions('reports.view')
  performance(@Query(new ZodValidationPipe(ReportQuerySchema)) query: unknown, @CurrentUser() user: AuthUser) {
    return this.reports.performance(query as never, user);
  }

  @Get('lost-reasons')
  @RequirePermissions('reports.view')
  lostReasons(@Query(new ZodValidationPipe(ReportQuerySchema)) query: unknown, @CurrentUser() user: AuthUser) {
    return this.reports.lostReasons(query as never, user);
  }

  @Get('follow-up')
  @RequirePermissions('reports.view')
  followUp(@Query(new ZodValidationPipe(ReportQuerySchema)) query: unknown, @CurrentUser() user: AuthUser) {
    return this.reports.followUpEfficiency(query as never, user);
  }
}
