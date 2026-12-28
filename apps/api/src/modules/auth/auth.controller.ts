import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Req,
  Res,

} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { AuthService } from './auth.service';
import { TwoFaService } from './two-fa.service';
import { PasswordService } from './password.service';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import {
  AllowWhenInactive,
  CurrentUser,
  Public,
  RequirePermissions,
  type AuthUser,
} from '../../common/decorators/auth.decorators';
import { PrismaService } from '../../common/prisma/prisma.module';
import { EnvService } from '../../config/env.service';
import { permissionsForRole } from '@insent/shared';
import {
  ChangePasswordSchema,
  Disable2faSchema,
  Enable2faSchema,
  ForgotPasswordSchema,
  LoginSchema,
  MfaLoginSchema,
  RegisterSchema,
  ResetPasswordSchema,
} from './dto';
import { REFRESH_TOKEN_COOKIE } from './tokens.service';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly twoFa: TwoFaService,
    private readonly password: PasswordService,
    private readonly prisma: PrismaService,
    private readonly env: EnvService,
  ) {}

  private meta(req: Request) {
    return { ip: req.ip, userAgent: req.headers['user-agent'] };
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('register')
  register(
    @Body(new ZodValidationPipe(RegisterSchema)) dto: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.auth.register(dto as never, this.meta(req), res);
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(200)
  @Post('login')
  login(
    @Body(new ZodValidationPipe(LoginSchema)) dto: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.auth.login(dto as never, this.meta(req), res);
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(200)
  @Post('login/2fa')
  loginMfa(
    @Body(new ZodValidationPipe(MfaLoginSchema)) dto: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { mfaToken, code } = dto as { mfaToken: string; code: string };
    return this.auth.loginWith2fa(mfaToken, code, this.meta(req), res);
  }

  @Public()
  @HttpCode(200)
  @Post('refresh')
  refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.auth.refresh(req.cookies?.[REFRESH_TOKEN_COOKIE], this.meta(req), res);
  }

  @HttpCode(200)
  @Post('logout')
  logout(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.auth.logout(req.cookies?.[REFRESH_TOKEN_COOKIE], res, this.meta(req));
  }

  @Public()
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  @HttpCode(200)
  @Post('password/forgot')
  forgot(
    @Body(new ZodValidationPipe(ForgotPasswordSchema)) dto: unknown,
    @Req() req: Request,
  ) {
    const { email } = dto as { email: string };
    return this.auth.forgotPassword(email, this.meta(req));
  }

  @Public()
  @HttpCode(200)
  @Post('password/reset')
  reset(
    @Body(new ZodValidationPipe(ResetPasswordSchema)) dto: unknown,
    @Req() req: Request,
  ) {
    const { token, password } = dto as { token: string; password: string };
    return this.auth.resetPassword(token, password, this.meta(req));
  }

  /** Current session: user + workspace + subscription state + permissions. */
  @Get('me')
  @AllowWhenInactive()
  async me(@CurrentUser() user: AuthUser) {
    const [dbUser, tenant] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({ where: { id: user.id } }),
      this.prisma.tenant.findUniqueOrThrow({
        where: { id: user.tenantId },
        include: {
          subscription: { include: { plan: true } },
          trialUsage: true,
          _count: { select: { users: true, projects: true } },
        },
      }),
    ]);
    const unitCount = await this.prisma.unit.count({ where: { tenantId: tenant.id, deletedAt: null } });
    const subscription = tenant.subscription;

    return {
      user: {
        id: dbUser.id,
        email: dbUser.email,
        fullName: dbUser.fullName,
        role: dbUser.role,
        mfaEnabled: dbUser.mfaEnabled,
        locale: tenant.locale,
        managerId: dbUser.managerId,
      },
      tenant: {
        id: tenant.id,
        name: tenant.name,
        status: tenant.status,
        locale: tenant.locale,
        logoPath: tenant.logoPath,
        brandColor: tenant.brandColor,
        trialEndsAt: tenant.trialEndsAt,
      },
      subscription: subscription
        ? {
            status: subscription.status,
            startedAt: subscription.startedAt,
            expiresAt: subscription.expiresAt,
            plan: subscription.plan
              ? {
                  id: subscription.plan.id,
                  code: subscription.plan.code,
                  nameAr: subscription.plan.nameAr,
                  nameEn: subscription.plan.nameEn,
                  monthlyPriceEgp: subscription.plan.monthlyPriceEgp,
                  userLimit: subscription.plan.userLimit,
                  unitLimit: subscription.plan.unitLimit,
                }
              : null,
            usage: {
              users: tenant._count.users,
              units: unitCount,
              importExportUsed: tenant.trialUsage?.importExportCount ?? 0,
              importExportLimit: subscription.status === 'TRIAL' ? this.env.trialImportExportLimit : null,
            },
          }
        : null,
      subscriptionActive: user.subscriptionActive,
      permissions: permissionsForRole(dbUser.role),
    };
  }

  @HttpCode(200)
  @Post('password/change')
  @AllowWhenInactive()
  changePassword(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(ChangePasswordSchema)) dto: unknown,
    @Req() req: Request,
  ) {
    const { currentPassword, newPassword } = dto as { currentPassword: string; newPassword: string };
    return this.prisma.user
      .findUniqueOrThrow({ where: { id: user.id } })
      .then((u) => this.auth.changePassword(u, currentPassword, newPassword, this.meta(req)));
  }

  // ------------------------------------------------------------------- 2FA

  /** Step 1: generate + persist (not yet active) a TOTP secret, return QR. */
  @Post('2fa/setup')
  @AllowWhenInactive()
  async setup2fa(@CurrentUser() user: AuthUser) {
    const dbUser = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    const setup = await this.twoFa.beginSetup(dbUser);
    await this.prisma.user.update({
      where: { id: user.id },
      data: { totpSecretEnc: this.twoFa.encryptSecret(setup.secret), mfaEnabled: false },
    });
    return { otpauthUrl: setup.otpauthUrl, qrDataUrl: setup.qrDataUrl };
  }

  /** Step 2: prove possession of the secret → 2FA becomes mandatory at login. */
  @Post('2fa/enable')
  @AllowWhenInactive()
  async enable2fa(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(Enable2faSchema)) dto: unknown,
  ) {
    const { code } = dto as { code: string };
    const dbUser = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    if (!dbUser.totpSecretEnc) {
      return { enabled: false as const, error: 'SETUP_REQUIRED' as const };
    }
    if (!this.twoFa.verifyEncrypted(dbUser.totpSecretEnc, code)) {
      return { enabled: false as const, error: 'INVALID_CODE' as const };
    }
    await this.prisma.user.update({ where: { id: user.id }, data: { mfaEnabled: true } });
    return { enabled: true as const };
  }

  @Post('2fa/disable')
  @AllowWhenInactive()
  async disable2fa(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(Disable2faSchema)) dto: unknown,
  ) {
    const { code, password } = dto as { code: string; password: string };
    const dbUser = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    if (!dbUser.totpSecretEnc) return { disabled: true as const };
    this.twoFa.assertValidCodeOrThrow(dbUser.totpSecretEnc, code);
    if (!(await this.password.verify(dbUser.passwordHash, password))) {
      return { disabled: false as const, error: 'INVALID_PASSWORD' as const };
    }
    await this.prisma.user.update({
      where: { id: user.id },
      data: { mfaEnabled: false, totpSecretEnc: null },
    });
    return { disabled: true as const };
  }
}
