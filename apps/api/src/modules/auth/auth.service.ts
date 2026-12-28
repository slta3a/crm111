import {
  BadRequestException,
  ConflictException,
  HttpException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import type { Response } from 'express';
import { createHash, randomBytes } from 'node:crypto';
import { permissionsForRole, normalizeEgyptianPhone, type Role } from '@insent/shared';
import { PrismaService } from '../../common/prisma/prisma.module';
import { AuditService } from '../../common/audit/audit.service';
import { NotificationService } from '../../common/notifications/notification.service';
import { EmailService } from '../../common/email/email.service';
import { EnvService } from '../../config/env.service';
import { PasswordService } from './password.service';
import { TokensService } from './tokens.service';
import { TwoFaService } from './two-fa.service';
import type { RegisterDto, LoginDto } from './dto';

const MAX_FAILED_LOGINS = 5;
const LOCK_MINUTES = 15;

export interface RequestMeta {
  ip?: string;
  userAgent?: string;
}

export interface SessionPayload {
  user: {
    id: string;
    email: string;
    fullName: string;
    role: Role;
    tenantId: string;
    locale: string;
  };
  tenant: { id: string; name: string; status: string };
  permissions: string[];
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly password: PasswordService,
    private readonly tokens: TokensService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationService,
    private readonly email: EmailService,
    private readonly env: EnvService,
    private readonly twoFa: TwoFaService,
  ) {}

  // ---------------------------------------------------------------- register

  /**
   * Company registration → creates the isolated tenant workspace with a
   * 14-day trial, the first Company Admin and the default configuration.
   */
  async register(dto: RegisterDto, meta: RequestMeta, res: Response): Promise<SessionPayload> {
    const existing = await this.prisma.user.findFirst({ where: { email: dto.email } });
    if (existing) {
      throw new ConflictException({
        code: 'EMAIL_TAKEN',
        message: 'This email is already registered. Sign in instead.',
      });
    }

    const trialEndsAt = new Date(Date.now() + this.env.trialDays * 24 * 3600 * 1000);
    // Trials run on the 30-user plan (unlimited units). If plans have not
    // been seeded yet the tenant is still created — its trial window is
    // authoritative and the subscription row is added at first payment.
    const plan30 = await this.prisma.plan.findFirst({ where: { code: 'USERS_30' } });

    const tenant = await this.prisma.tenant.create({
      data: {
        name: dto.companyName,
        status: 'TRIAL',
        locale: dto.locale,
        trialEndsAt,
        subscription: plan30 ? { create: { planId: plan30.id, status: 'TRIAL', durationMonths: 1 } } : undefined,
        trialUsage: { create: {} },
        storageUsage: { create: {} },
        distributionConfig: { create: {} },
        leadSources: {
          createMany: {
            data: [
              { key: 'facebook', nameAr: 'فيسبوك', nameEn: 'Facebook', type: 'FACEBOOK' },
              { key: 'instagram', nameAr: 'إنستغرام', nameEn: 'Instagram', type: 'INSTAGRAM' },
              { key: 'meta_ads', nameAr: 'إعلانات ميتا', nameEn: 'Meta Ads', type: 'META_ADS' },
              { key: 'tiktok', nameAr: 'تيك توك', nameEn: 'TikTok', type: 'TIKTOK' },
              { key: 'whatsapp', nameAr: 'واتساب', nameEn: 'WhatsApp', type: 'WHATSAPP' },
              { key: 'website', nameAr: 'الموقع الإلكتروني', nameEn: 'Website', type: 'WEBSITE' },
              { key: 'manual', nameAr: 'إدخال يدوي', nameEn: 'Manual entry', type: 'MANUAL' },
              { key: 'other', nameAr: 'أخرى', nameEn: 'Other', type: 'OTHER' },
            ],
          },
        },
        users: {
          create: {
            email: dto.email,
            fullName: dto.fullName,
            phone: dto.phone ? normalizeEgyptianPhone(dto.phone) : null,
            role: 'COMPANY_ADMIN',
            passwordHash: await this.password.hash(dto.password),
          },
        },
      },
      include: { users: true },
    });

    const admin = await this.prisma.user.findUniqueOrThrow({
      where: { id: tenant.users[0].id },
      include: { tenant: true },
    });
    await this.audit.log({
      tenantId: tenant.id,
      actorType: 'USER',
      actorId: admin.id,
      action: 'tenant.registered',
      entity: 'tenant',
      entityId: tenant.id,
      after: { name: tenant.name, trialEndsAt: tenant.trialEndsAt.toISOString() },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    await this.notifications.notifyUsers({
      tenantId: tenant.id,
      userIds: [admin.id],
      type: 'SYSTEM',
      title: dto.locale === 'ar' ? 'مرحباً بك في Insent CRM' : 'Welcome to Insent CRM',
      body:
        dto.locale === 'ar'
          ? `تجربتك المجانية نشطة حتى ${trialEndsAt.toISOString().slice(0, 10)}. استمتع!`
          : `Your free trial is active until ${trialEndsAt.toISOString().slice(0, 10)}.`,
    });
    await this.notifications.notifyOwner({
      type: 'SYSTEM',
      title: 'New company registered',
      body: `"${tenant.name}" started a free trial.`,
      entity: 'tenant',
      entityId: tenant.id,
    });
    await this.email.notifyOwner('New Insent CRM trial', `Company: ${tenant.name}\nEmail: ${dto.email}`);

    return this.issueSession(admin, meta, res);
  }

  // ------------------------------------------------------------------- login

  async login(dto: LoginDto, meta: RequestMeta, res: Response): Promise<SessionPayload | { mfaRequired: true; mfaToken: string }> {
    const candidates = await this.prisma.user.findMany({
      where: { email: dto.email },
      include: { tenant: true },
    });

    if (candidates.length === 0) {
      // Uniform message — never reveal whether an account exists.
      throw new UnauthorizedException({ code: 'LOGIN_FAILED', message: 'Invalid email or password' });
    }

    let user = candidates[0];
    if (candidates.length > 1) {
      if (!dto.workspaceId) {
        throw new HttpException(
          {
            code: 'MULTIPLE_WORKSPACES',
            message: 'This email belongs to multiple companies — choose your workspace.',
            details: {
              workspaces: candidates.map((c) => ({ tenantId: c.tenantId, companyName: c.tenant.name })),
            },
          },
          409,
        );
      }
      const match = candidates.find((c) => c.tenantId === dto.workspaceId);
      if (!match) throw new UnauthorizedException({ code: 'LOGIN_FAILED', message: 'Invalid email or password' });
      user = match;
    }

    if (user.lockedUntil && user.lockedUntil > new Date()) {
      throw new HttpException(
        {
          code: 'ACCOUNT_LOCKED',
          message: `Too many failed attempts. Try again after ${user.lockedUntil.toISOString()}.`,
        },
        423,
      );
    }

    const ok = await this.password.verify(user.passwordHash, dto.password);
    if (!ok) {
      const failed = user.failedLoginAttempts + 1;
      await this.prisma.user.update({
        where: { id: user.id },
        data: {
          failedLoginAttempts: failed,
          lockedUntil: failed >= MAX_FAILED_LOGINS ? new Date(Date.now() + LOCK_MINUTES * 60000) : null,
        },
      });
      if (failed >= MAX_FAILED_LOGINS) {
        await this.audit.log({
          tenantId: user.tenantId,
          actorType: 'USER',
          actorId: user.id,
          action: 'auth.account_locked',
          entity: 'user',
          entityId: user.id,
          ip: meta.ip,
          userAgent: meta.userAgent,
        });
      }
      throw new UnauthorizedException({ code: 'LOGIN_FAILED', message: 'Invalid email or password' });
    }

    if (user.status !== 'ACTIVE') {
      throw new UnauthorizedException({ code: 'ACCOUNT_INACTIVE', message: 'This account is deactivated.' });
    }
    if (user.tenant.status === 'SUSPENDED') {
      throw new HttpException({ code: 'TENANT_SUSPENDED', message: 'This company account is suspended.' }, 403);
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: { failedLoginAttempts: 0, lockedUntil: null, lastLoginAt: new Date() },
    });

    if (user.mfaEnabled && user.totpSecretEnc) {
      const mfaToken = await this.tokens.signMfaToken(user, '');
      return { mfaRequired: true, mfaToken };
    }

    return this.issueSession(user, meta, res);
  }

  async loginWith2fa(mfaToken: string, code: string, meta: RequestMeta, res: Response): Promise<SessionPayload> {
    const payload = await this.tokens.verifyMfaToken(mfaToken);
    const user = await this.prisma.user.findUnique({ where: { id: payload.sub }, include: { tenant: true } });
    if (!user || !user.totpSecretEnc || !user.mfaEnabled) {
      throw new UnauthorizedException({ code: 'MFA_NOT_ENABLED', message: 'Two-factor is not enabled' });
    }
    if (!this.twoFa.verifyEncrypted(user.totpSecretEnc, code)) {
      throw new UnauthorizedException({ code: 'MFA_CODE_INVALID', message: 'Invalid verification code' });
    }
    return this.issueSession(user, meta, res);
  }

  // ----------------------------------------------------------------- refresh

  async refresh(rawToken: string | undefined, meta: RequestMeta, res: Response): Promise<SessionPayload> {
    if (!rawToken) throw new UnauthorizedException({ code: 'REFRESH_INVALID', message: 'No session' });
    const rotated = await this.tokens.rotateRefreshToken(rawToken, meta);
    const user = await this.prisma.user.findUnique({
      where: { id: rotated.userId },
      include: { tenant: true },
    });
    if (!user) throw new UnauthorizedException({ code: 'REFRESH_INVALID', message: 'No session' });
    return this.issueSession(user, meta, res, { refreshToken: rotated.newRaw, familyId: rotated.familyId });
  }

  async logout(rawToken: string | undefined, res: Response, meta: RequestMeta): Promise<{ ok: true }> {
    if (rawToken) await this.tokens.revokeByRaw(rawToken);
    this.tokens.clearAuthCookies(res);
    return { ok: true };
  }

  // --------------------------------------------------------- password reset

  async forgotPassword(email: string, meta: RequestMeta): Promise<{ sent: boolean; devToken?: string }> {
    const user = await this.prisma.user.findFirst({
      where: { email },
      include: { tenant: { select: { locale: true } } },
    });
    // Always respond the same way — never leak account existence.
    if (!user) return { sent: true };

    const raw = randomBytes(32).toString('base64url');
    await this.prisma.passwordResetToken.create({
      data: {
        userId: user.id,
        tokenHash: createHash('sha256').update(raw).digest('hex'),
        expiresAt: new Date(Date.now() + 3600 * 1000),
      },
    });
    await this.audit.log({
      tenantId: user.tenantId,
      actorType: 'USER',
      actorId: user.id,
      action: 'auth.password_reset_requested',
      entity: 'user',
      entityId: user.id,
      ip: meta.ip,
    });

    const link = `${this.env.publicWebUrl}/${user.tenant.locale}/reset-password?token=${raw}`;
    if (this.email.configured) {
      await this.email.send(
        user.email,
        'Insent CRM — password reset',
        `Reset your password (valid 1 hour):\n${link}\n\nIf you did not request this, ignore this email.`,
      );
      return { sent: true };
    }
    // Email not configured yet: expose the reset link ONLY outside production
    // so development/testing is possible without SMTP. In production the
    // owner must configure SMTP_URL — see docs/OWNER-SETUP.md.
    if (this.env.nodeEnv !== 'production') {
      this.logger.warn(`SMTP not configured — dev reset link for ${email}: ${link}`);
      return { sent: true, devToken: raw };
    }
    return { sent: true };
  }

  async resetPassword(token: string, newPassword: string, meta: RequestMeta): Promise<{ ok: true }> {
    const tokenHash = createHash('sha256').update(token).digest('hex');
    const record = await this.prisma.passwordResetToken.findUnique({ where: { tokenHash } });
    if (!record || record.usedAt || record.expiresAt < new Date()) {
      throw new BadRequestException({ code: 'RESET_TOKEN_INVALID', message: 'This reset link is invalid or expired' });
    }
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: record.userId },
        data: { passwordHash: await this.password.hash(newPassword) },
      }),
      this.prisma.passwordResetToken.update({
        where: { id: record.id },
        data: { usedAt: new Date() },
      }),
    ]);
    await this.tokens.revokeAllForUser(record.userId);
    await this.audit.log({
      actorType: 'USER',
      actorId: record.userId,
      action: 'auth.password_reset_completed',
      entity: 'user',
      entityId: record.userId,
      ip: meta.ip,
    });
    return { ok: true };
  }

  async changePassword(
    user: { id: string; email: string; passwordHash: string },
    currentPassword: string,
    newPassword: string,
    meta: RequestMeta,
  ): Promise<{ ok: true }> {
    const ok = await this.password.verify(user.passwordHash, currentPassword);
    if (!ok) throw new UnauthorizedException({ code: 'CURRENT_PASSWORD_INVALID', message: 'Current password is incorrect' });
    await this.prisma.user.update({ where: { id: user.id }, data: { passwordHash: await this.password.hash(newPassword) } });
    await this.tokens.revokeAllForUser(user.id);
    await this.audit.log({
      actorType: 'USER',
      actorId: user.id,
      action: 'auth.password_changed',
      entity: 'user',
      entityId: user.id,
      ip: meta.ip,
    });
    return { ok: true };
  }

  // ---------------------------------------------------------------- internal

  private async issueSession(
    user: { id: string; email: string; fullName: string; role: Role; tenantId: string; tenant: { locale: string; name: string; status: string; id: string } },
    meta: RequestMeta,
    res: Response,
    reuse?: { refreshToken: string; familyId: string },
  ): Promise<SessionPayload> {
    let refreshToken: string;
    let familyId: string;
    if (reuse) {
      refreshToken = reuse.refreshToken;
      familyId = reuse.familyId;
    } else {
      const issued = await this.tokens.issueRefreshToken(user.id, null, meta);
      refreshToken = issued.raw;
      familyId = issued.familyId;
    }
    const accessToken = await this.tokens.signAccessToken(user, familyId);
    this.tokens.setAuthCookies(res, accessToken, refreshToken);

    await this.audit.log({
      tenantId: user.tenantId,
      actorType: 'USER',
      actorId: user.id,
      action: 'auth.login',
      entity: 'user',
      entityId: user.id,
      ip: meta.ip,
      userAgent: meta.userAgent,
    });

    return {
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
        tenantId: user.tenantId,
        locale: user.tenant.locale,
      },
      tenant: { id: user.tenant.id, name: user.tenant.name, status: user.tenant.status },
      permissions: permissionsForRole(user.role),
    };
  }
}
