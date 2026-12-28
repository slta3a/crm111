import { BadRequestException, Body, Controller, Get, HttpCode, PipeTransform, ArgumentMetadata, Post, Req, Res, UseGuards } from '@nestjs/common';
import { ThrottlerGuard, Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { OwnerAuthService } from './owner-auth.service';
import { OWNER_REFRESH_COOKIE, Public, CurrentOwner, OwnerUser } from '../../common/owner-auth.guard';

class ZodValidationPipe implements PipeTransform {
  constructor(private readonly schema: z.ZodTypeAny) {}
  transform(value: unknown, _metadata: ArgumentMetadata): unknown {
    const result = this.schema.safeParse(value);
    if (!result.success) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Invalid request data',
        details: result.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      });
    }
    return result.data;
  }
}

const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1).max(128),
});
const EnrollQrSchema = z.object({ enrollToken: z.string().min(10), email: z.string().email() });
const EnrollCompleteSchema = z.object({
  enrollToken: z.string().min(10),
  email: z.string().email(),
  code: z.string().regex(/^\d{6}$/),
});
const MfaSchema = z.object({
  mfaToken: z.string().min(10),
  email: z.string().email(),
  code: z.string().regex(/^\d{6}$/),
});

@Controller('auth')
@UseGuards(ThrottlerGuard)
export class OwnerAuthController {
  constructor(private readonly auth: OwnerAuthService) {}

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } }) // stricter than the app API
  @HttpCode(200)
  @Post('login')
  login(
    @Body(new ZodValidationPipe(LoginSchema)) dto: { email: string; password: string },
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.auth.login(dto.email, dto.password, { ip: req.ip }, res);
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(200)
  @Post('2fa/enroll')
  enrollQr(
    @Body(new ZodValidationPipe(EnrollQrSchema)) dto: { enrollToken: string; email: string },
  ) {
    return this.auth.begin2FAEnrollment(dto.enrollToken, dto.email);
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(200)
  @Post('2fa/complete')
  enrollComplete(
    @Body(new ZodValidationPipe(EnrollCompleteSchema)) dto: { enrollToken: string; email: string; code: string },
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.auth.complete2FAEnrollment(dto.enrollToken, dto.code, dto.email, { ip: req.ip }, res);
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(200)
  @Post('login/2fa')
  loginMfa(
    @Body(new ZodValidationPipe(MfaSchema)) dto: { mfaToken: string; email: string; code: string },
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.auth.loginWithMfa(dto.mfaToken, dto.code, dto.email, { ip: req.ip }, res);
  }

  @Public()
  @HttpCode(200)
  @Post('refresh')
  refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.auth.refresh(req.cookies?.[OWNER_REFRESH_COOKIE], { ip: req.ip }, res);
  }

  @HttpCode(200)
  @Post('logout')
  logout(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.auth.logout(req.cookies?.[OWNER_REFRESH_COOKIE], res);
  }

  @Get('me')
  me(@CurrentOwner() owner: OwnerUser) {
    return { owner };
  }
}
