import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Request } from 'express';
import { ProjectsService } from './projects.service';
import { UnitsService } from '../units/units.service';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { CurrentUser, RequirePermissions, type AuthUser } from '../../common/decorators/auth.decorators';
import { CreateProjectSchema, CreateUnitSchema, ReserveUnitSchema, UpdateProjectSchema, UpdateUnitSchema } from '../dto';

@Controller('projects')
export class ProjectsController {
  constructor(
    private readonly projects: ProjectsService,
    private readonly units: UnitsService,
  ) {}

  @Get()
  @RequirePermissions('projects.view')
  list(@CurrentUser() user: AuthUser, @Query('q') q?: string) {
    return this.projects.list(user, q);
  }

  @Get(':id')
  @RequirePermissions('projects.view')
  detail(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.projects.detail(id, user);
  }

  @Post()
  @RequirePermissions('projects.manage')
  create(
    @Body(new ZodValidationPipe(CreateProjectSchema)) dto: unknown,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
  ) {
    return this.projects.create(dto as never, user, req.ip);
  }

  @Patch(':id')
  @RequirePermissions('projects.manage')
  update(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(UpdateProjectSchema)) dto: unknown,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
  ) {
    return this.projects.update(id, dto as never, user, req.ip);
  }

  @Delete(':id')
  @RequirePermissions('projects.manage')
  remove(@Param('id') id: string, @CurrentUser() user: AuthUser, @Req() req: Request) {
    return this.projects.remove(id, user, req.ip);
  }

  @Post(':id/images')
  @RequirePermissions('projects.manage')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 10 * 1024 * 1024 } }))
  uploadImage(
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
  ) {
    return this.projects.uploadImage(id, file, user, req.ip);
  }

  // ------------------------------- units (nested under projects for reads) --

  @Get(':id/units')
  @RequirePermissions('units.view')
  projectUnits(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.units.list(user, { projectId: id });
  }
}

@Controller('units')
export class UnitsController {
  constructor(private readonly units: UnitsService) {}

  @Get()
  @RequirePermissions('units.view')
  list(
    @CurrentUser() user: AuthUser,
    @Query('projectId') projectId?: string,
    @Query('status') status?: string,
    @Query('q') q?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.units.list(user, {
      projectId,
      status,
      q,
      page: page ? Number(page) : undefined,
      pageSize: pageSize ? Number(pageSize) : undefined,
    });
  }

  @Get('usage')
  usage(@CurrentUser() user: AuthUser) {
    return this.units.usage(user.tenantId);
  }

  @Post()
  @RequirePermissions('units.manage')
  create(
    @Body(new ZodValidationPipe(CreateUnitSchema)) dto: unknown,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
  ) {
    return this.units.create(dto as never, user, req.ip);
  }

  @Patch(':id')
  @RequirePermissions('units.manage')
  update(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(UpdateUnitSchema)) dto: unknown,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
  ) {
    return this.units.update(id, dto as never, user, req.ip);
  }

  @Post(':id/reserve')
  @RequirePermissions('units.reserve')
  reserve(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(ReserveUnitSchema)) dto: unknown,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
  ) {
    return this.units.reserve(id, dto as never, user, req.ip);
  }

  @Post(':id/sold')
  @RequirePermissions('units.manage')
  markSold(@Param('id') id: string, @CurrentUser() user: AuthUser, @Req() req: Request) {
    return this.units.markSold(id, user, req.ip);
  }

  @Delete(':id')
  @RequirePermissions('units.manage')
  remove(@Param('id') id: string, @CurrentUser() user: AuthUser, @Req() req: Request) {
    return this.units.remove(id, user, req.ip);
  }
}
