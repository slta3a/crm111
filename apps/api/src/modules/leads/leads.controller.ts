import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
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
import { LeadsService } from './leads.service';
import { LeadImportExportService } from './lead-import-export.service';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import {
  CurrentUser,
  RequirePermissions,
  type AuthUser,
} from '../../common/decorators/auth.decorators';
import {
  AssignLeadSchema,
  BulkLeadSchema,
  CreateLeadSchema,
  CreateNoteSchema,
  LeadQuerySchema,
  MergeLeadsSchema,
  UpdateLeadSchema,
} from '../dto';

@Controller('leads')
export class LeadsController {
  constructor(
    private readonly leads: LeadsService,
    private readonly importExport: LeadImportExportService,
  ) {}

  private ip(req: Request): string | undefined {
    return req.ip;
  }

  @Get()
  @RequirePermissions('leads.view')
  list(
    @Query(new ZodValidationPipe(LeadQuerySchema)) query: unknown,
    @CurrentUser() user: AuthUser,
  ) {
    return this.leads.list(query as never, user);
  }

  @Get('kanban')
  @RequirePermissions('leads.view')
  kanban(@CurrentUser() user: AuthUser) {
    return this.leads.kanban(user);
  }

  /** The tenant's lead sources (campaign forms, filters). */
  @Get('sources')
  @RequirePermissions('leads.view')
  sources(@CurrentUser() user: AuthUser) {
    return this.leads.sources(user);
  }

  @Get('duplicates')
  @RequirePermissions('leads.view.duplicates')
  duplicates(@CurrentUser() user: AuthUser) {
    return this.leads.duplicates(user);
  }

  @Post('duplicates/merge')
  @RequirePermissions('leads.merge')
  merge(
    @Body(new ZodValidationPipe(MergeLeadsSchema)) dto: unknown,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
  ) {
    return this.leads.merge(dto as never, user, this.ip(req));
  }

  @Post('import')
  @RequirePermissions('leads.import')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 10 * 1024 * 1024 } }))
  @HttpCode(200)
  importCsv(
    @UploadedFile() file: Express.Multer.File | undefined,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
  ) {
    if (!file) {
      throw new BadRequestException({
        code: 'FILE_REQUIRED',
        message: 'Attach a CSV file in the "file" field',
      });
    }
    return this.importExport.importCsv(file, user, this.ip(req));
  }

  @Get('export')
  @RequirePermissions('leads.export')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async exportCsv(
    @Query(new ZodValidationPipe(LeadQuerySchema)) query: unknown,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const { csv, filename } = await this.importExport.exportCsv(query as never, user, this.ip(req));
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(csv);
  }

  @HttpCode(200)
  @Post('bulk')
  @RequirePermissions('leads.update')
  bulk(
    @Body(new ZodValidationPipe(BulkLeadSchema)) dto: unknown,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
  ) {
    return this.leads.bulk(dto as never, user, this.ip(req));
  }

  @Get(':id')
  @RequirePermissions('leads.view')
  detail(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.leads.detail(id, user);
  }

  @Get(':id/activities')
  @RequirePermissions('leads.view')
  activities(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Query('page') page?: string,
  ) {
    return this.leads.activities(id, user, Number(page) || 1);
  }

  @Post()
  @RequirePermissions('leads.create')
  create(
    @Body(new ZodValidationPipe(CreateLeadSchema)) dto: unknown,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
  ) {
    return this.leads.create(dto as never, user, this.ip(req));
  }

  @Patch(':id')
  @RequirePermissions('leads.update')
  update(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(UpdateLeadSchema)) dto: unknown,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
  ) {
    return this.leads.update(id, dto as never, user, this.ip(req));
  }

  /**
   * Status-only move — the endpoint sales employees use (their permission is
   * `leads.update.status`, not the broader `leads.update`).
   */
  @HttpCode(200)
  @Post(':id/status')
  @RequirePermissions('leads.update.status')
  updateStatus(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(UpdateLeadSchema.pick({ status: true, lostReason: true }))) dto: unknown,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
  ) {
    return this.leads.update(id, dto as never, user, this.ip(req));
  }

  @HttpCode(200)
  @Post(':id/assign')
  @RequirePermissions('leads.assign')
  assign(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(AssignLeadSchema)) dto: unknown,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
  ) {
    const { userId, reason } = dto as { userId: string; reason?: string };
    return this.leads.assign(id, userId, reason, user, this.ip(req));
  }

  @HttpCode(200)
  @Post(':id/notes')
  @RequirePermissions('leads.notes.create')
  addNote(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(CreateNoteSchema)) dto: unknown,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
  ) {
    const { body } = dto as { body: string };
    return this.leads.addNote(id, body, user, this.ip(req));
  }

  @Delete(':id')
  @RequirePermissions('leads.delete')
  remove(@Param('id') id: string, @CurrentUser() user: AuthUser, @Req() req: Request) {
    return this.leads.remove(id, user, this.ip(req));
  }
}
