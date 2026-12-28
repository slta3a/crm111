import { Body, Controller, Get, HttpCode, Param, Post, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { AiService, LogCallSchema, AnalyzeSchema } from './ai.service';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { AllowWhenInactive, CurrentUser, RequirePermissions, type AuthUser } from '../../common/decorators/auth.decorators';

@Controller('ai')
export class AiController {
  constructor(private readonly ai: AiService) {}

  @Get('status')
  @RequirePermissions('ai.view')
  status() {
    return this.ai.status();
  }

  @Post('calls')
  @RequirePermissions('calls.log')
  logCall(
    @Body(new ZodValidationPipe(LogCallSchema)) dto: unknown,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
  ) {
    return this.ai.logCall(dto as never, user, req.ip);
  }

  @Get('calls')
  listCalls(@CurrentUser() user: AuthUser, @Query('leadId') leadId?: string) {
    return this.ai.listCalls(user, leadId);
  }

  @HttpCode(200)
  @Post('calls/:id/analyze')
  @RequirePermissions('ai.view')
  analyze(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(AnalyzeSchema)) dto: unknown,
    @CurrentUser() user: AuthUser,
  ) {
    const { kind } = dto as { kind: 'SUMMARY' | 'SENTIMENT' | 'OBJECTION' | 'COACHING' | 'NEXT_ACTION' };
    return this.ai.analyze(id, kind, user);
  }

  @Get('analyses')
  analyses(@CurrentUser() user: AuthUser, @Query('leadId') leadId?: string) {
    return this.ai.analyses(user, leadId);
  }
}
