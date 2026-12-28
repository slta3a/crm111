import {
  BadRequestException,
  HttpException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomBytes } from 'node:crypto';
import { verify } from '@node-rs/argon2';
import { Secret, TOTP } from 'otpauth';
import QRCode from 'qrcode';
import type { Response } from 'express';
import { OwnerPrismaService } from '../../common/owner-prisma.module';
import { OwnerCryptoService } from '../../common/owner-crypto.service';
import { OwnerAuditService } from '../../common/owner-audit.service';
import { EnvService } from '../../config/env.service';
import {
  OWNER_ACCESS_COOKIE,
  OWNER_REFRESH_COOKIE,
} from '../../common/owner-auth.guard';

const MAX_FAILED = 5;
const LOCK_MINUTES = 15;

/**
 * Owner-console authentication.
 *
 * TWO-FACTOR IS MANDATORY: the first successful password login forces
 * TOTP enrollment; no session is issued until enrollment completes.
 * Sessions: short-lived access JWT (10 min) + rotating refresh token.
 */
@Injectable()
export class OwnerAuthService {
  constructor(
    private readonly prisma: OwnerPrismaService,
    private readonly jwt: JwtService,
    private readonly crypto: OwnerCryptoService,
    private readonly audit: OwnerAuditService,
    private readonly env: EnvService,
  ) {}

  async login(email: string, password: string, meta: { ip?: string }, res: Response) {
    const owner = await this.prisma.ownerUser.findUnique({ where: { email: email.toLowerCase() } });
    if (!owner) throw new UnauthorizedException({ code: 'LOGIN_FAILED', message: 'Invalid email or password' });

    if (owner.lockedUntil && owner.lockedUntil > new Date()) {
      throw new HttpException({ code: 'ACCOUNT_LOCKED', message: 'Too many attempts — try later' }, 423);
    }

    if (!(await verify(owner.passwordHash, password))) {
      const failed = owner.failedLoginAttempts + 1;
      await this.prisma.ownerUser.update({
        where: { id: owner.id },
        data: {
          failedLoginAttempts: failed,
          lockedUntil: failed >= MAX_FAILED ? new Date(Date.now() + LOCK_MINUTES * 60000) : null,
        },
      });
      throw new UnauthorizedException({ code: 'LOGIN_FAILED', message: 'Invalid email or password' });
    }

    if (owner.status !== 'ACTIVE') {
      throw new UnauthorizedException({ code: 'ACCOUNT_INACTIVE', message: 'Account disabled' });
    }

    await this.prisma.ownerUser.update({
      where: { id: owner.id },
      data: { failedLoginAttempts: 0, lockedUntil: null, lastLoginAt: new Date() },
    });

    // ---- mandatory 2FA -----------------------------------------------------
    if (!owner.totpSecretEnc || !owner.mfaEnabled) {
      // First login: begin enrollment. No session yet.
      const secret = new Secret({ size: 20 });
      const pendingEnc = this.crypto.encrypt(secret.base32);
      await this.prisma.ownerUser.update({
        where: { id: owner.id },
        data: { totpSecretEnc: pendingEnc, mfaEnabled: false },
      });
      const enrollToken = await this.jwt.signAsync(
        { sub: owner.id, stage: 'enroll' },
        { secret: this.env.jwtSecret, audience: 'insent-owner-enroll', issuer: 'insent', expiresIn: '10m' },
      );
      return { mustEnroll2FA: true as const, enrollToken };
    }

    // Has 2FA: password ok → challenge TOTP.
    const mfaToken = await this.jwt.signAsync(
      { sub: owner.id, stage: 'mfa' },
      { secret: this.env.jwtSecret, audience: 'insent-owner-mfa', issuer: 'insent', expiresIn: '5m' },
    );
    return { mfaRequired: true as const, mfaToken };
  }

  /** Step 1 of first-login enrollment: returns the QR to scan. */
  async begin2FAEnrollment(enrollToken: string, email: string) {
    await this.verifyStageToken(enrollToken, 'insent-owner-enroll', email);
    const owner = await this.prisma.ownerUser.findUniqueOrThrow({ where: { email: email.toLowerCase() } });
    if (!owner.totpSecretEnc) throw new BadRequestException({ code: 'ENROLLMENT_NOT_STARTED', message: 'Sign in first' });
    const secret = this.crypto.decrypt(owner.totpSecretEnc);
    const totp = new TOTP({ issuer: 'Insent CRM Owner', label: encodeURIComponent(owner.email), digits: 6, period: 30, secret: Secret.fromBase32(secret) });
    const qrDataUrl = await QRCode.toDataURL(totp.toString(), { margin: 1, width: 240 });
    return { otpauthUrl: totp.toString(), qrDataUrl };
  }

  /** Step 2 of first-login enrollment: verify code → enable 2FA → session. */
  async complete2FAEnrollment(enrollToken: string, code: string, email: string, meta: { ip?: string }, res: Response) {
    await this.verifyStageToken(enrollToken, 'insent-owner-enroll', email);
    const owner = await this.prisma.ownerUser.findUniqueOrThrow({ where: { email: email.toLowerCase() } });
    if (!owner.totpSecretEnc) throw new BadRequestException({ code: 'ENROLLMENT_NOT_STARTED', message: 'Sign in first' });
    if (!this.verifyTotp(owner.totpSecretEnc, code)) {
      throw new UnauthorizedException({ code: 'MFA_CODE_INVALID', message: 'Invalid code — try again' });
    }
    await this.prisma.ownerUser.update({ where: { id: owner.id }, data: { mfaEnabled: true } });
    await this.audit.log({ ownerId: owner.id, action: 'owner.2fa_enabled', entity: 'owner_user', entityId: owner.id, ip: meta.ip });
    return this.issueSession(owner, meta, res);
  }

  /** Regular login with 2FA: password passed → verify TOTP → session. */
  async loginWithMfa(mfaToken: string, code: string, email: string, meta: { ip?: string }, res: Response) {
    const sub = await this.verifyStageToken(mfaToken, 'insent-owner-mfa', email);
    const owner = await this.prisma.ownerUser.findUniqueOrThrow({ where: { id: sub } });
    if (!owner.mfaEnabled || !owner.totpSecretEnc) {
      throw new UnauthorizedException({ code: 'MFA_NOT_ENABLED', message: 'Enroll two-factor first' });
    }
    if (!this.verifyTotp(owner.totpSecretEnc, code)) {
      throw new UnauthorizedException({ code: 'MFA_CODE_INVALID', message: 'Invalid code' });
    }
    await this.audit.log({ ownerId: owner.id, action: 'owner.login', entity: 'owner_user', entityId: owner.id, ip: meta.ip });
    return this.issueSession(owner, meta, res);
  }

  async refresh(rawToken: string | undefined, meta: { ip?: string }, res: Response) {
    if (!rawToken) throw new UnauthorizedException({ code: 'REFRESH_INVALID', message: 'No session' });
    const tokenHash = createHash('sha256').update(rawToken).digest('hex');
    const stored = await this.prisma.ownerRefreshToken.findUnique({
      where: { tokenHash },
      include: { owner: true },
    });
    if (!stored) throw new UnauthorizedException({ code: 'REFRESH_INVALID', message: 'Session expired' });
    if (stored.revokedAt) {
      await this.prisma.ownerRefreshToken.updateMany({
        where: { familyId: stored.familyId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      throw new UnauthorizedException({ code: 'REFRESH_REUSED', message: 'Session replay detected' });
    }
    if (stored.expiresAt < new Date() || stored.owner.status !== 'ACTIVE') {
      throw new UnauthorizedException({ code: 'REFRESH_INVALID', message: 'Session expired' });
    }
    const newRaw = randomBytes(48).toString('base64url');
    await this.prisma.$transaction([
      this.prisma.ownerRefreshToken.update({ where: { id: stored.id }, data: { revokedAt: new Date() } }),
      this.prisma.ownerRefreshToken.create({
        data: {
          ownerId: stored.ownerId,
          tokenHash: createHash('sha256').update(newRaw).digest('hex'),
          familyId: stored.familyId,
          expiresAt: new Date(Date.now() + this.env.refreshTokenTtlDays * 86400000),
          ip: meta.ip,
        },
      }),
    ]);
    return this.issueSession(stored.owner, meta, res, newRaw, stored.familyId);
  }

  async logout(rawToken: string | undefined, res: Response) {
    if (rawToken) {
      await this.prisma.ownerRefreshToken.updateMany({
        where: { tokenHash: createHash('sha256').update(rawToken).digest('hex'), revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    res.clearCookie(OWNER_ACCESS_COOKIE, { httpOnly: true, secure: this.env.cookieSecure, sameSite: 'strict' });
    res.clearCookie(OWNER_REFRESH_COOKIE, { httpOnly: true, secure: this.env.cookieSecure, sameSite: 'strict' });
    return { ok: true as const };
  }

  // ---------------------------------------------------------------- internal

  private async verifyStageToken(token: string, audience: string, expectedEmail: string): Promise<string> {
    try {
      const payload = await this.jwt.verifyAsync<{ sub: string; stage: string }>(token, {
        secret: this.env.jwtSecret,
        audience,
        issuer: 'insent',
      });
      const owner = await this.prisma.ownerUser.findUniqueOrThrow({ where: { id: payload.sub } });
      if (owner.email.toLowerCase() !== expectedEmail.toLowerCase()) {
        throw new Error('email mismatch');
      }
      return payload.sub;
    } catch {
      throw new UnauthorizedException({ code: 'STAGE_TOKEN_INVALID', message: 'Step expired — start again' });
    }
  }

  private verifyTotp(encrypted: string, code: string): boolean {
    const secret = this.crypto.decrypt(encrypted);
    const totp = new TOTP({ digits: 6, period: 30, secret: Secret.fromBase32(secret) });
    return totp.validate({ token: code, window: 1 }) !== null;
  }

  private async issueSession(
    owner: { id: string; email: string; fullName: string },
    meta: { ip?: string },
    res: Response,
    reuseRefresh?: string,
    familyId?: string,
  ) {
    let refreshToken = reuseRefresh;
    let family = familyId;
    if (!refreshToken || !family) {
      family = randomBytes(16).toString('hex');
      refreshToken = randomBytes(48).toString('base64url');
      await this.prisma.ownerRefreshToken.create({
        data: {
          ownerId: owner.id,
          tokenHash: createHash('sha256').update(refreshToken).digest('hex'),
          familyId: family,
          expiresAt: new Date(Date.now() + this.env.refreshTokenTtlDays * 86400000),
          ip: meta.ip,
        },
      });
    }
    const accessToken = await this.jwt.signAsync(
      { sub: owner.id, fam: family },
      { secret: this.env.jwtSecret, audience: 'insent-owner', issuer: 'insent', expiresIn: this.env.accessTokenTtlSeconds },
    );

    const common = {
      httpOnly: true,
      secure: this.env.cookieSecure,
      sameSite: 'strict' as const,
      domain: this.env.cookieDomain || undefined,
    };
    res.cookie(OWNER_ACCESS_COOKIE, accessToken, { ...common, maxAge: this.env.accessTokenTtlSeconds * 1000, path: '/' });
    res.cookie(OWNER_REFRESH_COOKIE, refreshToken, { ...common, maxAge: this.env.refreshTokenTtlDays * 86400000, path: '/v1/auth' });

    return { owner: { id: owner.id, email: owner.email, fullName: owner.fullName } };
  }
}
