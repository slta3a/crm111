import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { Response } from 'express';
import type { Role } from '@insent/shared';
import { PrismaService } from '../../common/prisma/prisma.module';
import { EnvService } from '../../config/env.service';
import { ACCESS_TOKEN_COOKIE, type AccessTokenPayload } from '../../common/guards/jwt-auth.guard';

export const REFRESH_TOKEN_COOKIE = 'insent_rt';

/**
 * Token lifecycle:
 *
 *  ACCESS TOKEN — short-lived JWT (default 15 min) in an HttpOnly cookie.
 *                Verified by signature; the user is re-loaded from the
 *                database on every request anyway.
 *
 *  REFRESH TOKEN — opaque 48-byte random, stored ONLY as sha256 hash.
 *                Rotated on every use. If a REVOKED token is presented
 *                again (theft signal), the whole token FAMILY is revoked.
 */
@Injectable()
export class TokensService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly env: EnvService,
  ) {}

  // ------------------------------------------------------------------ access

  signAccessToken(user: { id: string; tenantId: string; role: Role }, familyId: string): Promise<string> {
    return this.jwt.signAsync(
      { sub: user.id, tid: user.tenantId, role: user.role, fam: familyId },
      {
        secret: this.env.jwtAccessSecret,
        audience: 'insent-app',
        issuer: 'insent',
        expiresIn: this.env.jwtAccessTtlSeconds,
      },
    );
  }

  /** Short-lived token binding a user to a pending 2FA step (never grants API access). */
  signMfaToken(user: { id: string; tenantId: string }, familyId: string): Promise<string> {
    return this.jwt.signAsync(
      { sub: user.id, tid: user.tenantId, fam: familyId },
      { secret: this.env.jwtAccessSecret, audience: 'insent-mfa', issuer: 'insent', expiresIn: '5m' },
    );
  }

  async verifyMfaToken(token: string): Promise<{ sub: string; tid: string; fam: string }> {
    try {
      return await this.jwt.verifyAsync(token, {
        secret: this.env.jwtAccessSecret,
        audience: 'insent-mfa',
        issuer: 'insent',
      });
    } catch {
      throw new UnauthorizedException({ code: 'MFA_TOKEN_INVALID', message: 'Two-factor step expired — sign in again' });
    }
  }

  // ----------------------------------------------------------------- refresh

  private hashToken(raw: string): string {
    return createHash('sha256').update(raw).digest('hex');
  }

  async issueRefreshToken(
    userId: string,
    familyId: string | null,
    meta: { ip?: string; userAgent?: string },
  ): Promise<{ raw: string; familyId: string }> {
    const family = familyId ?? randomBytes(16).toString('hex');
    const raw = randomBytes(48).toString('base64url');
    const expiresAt = new Date(Date.now() + this.env.refreshTokenTtlDays * 24 * 3600 * 1000);
    await this.prisma.refreshToken.create({
      data: {
        userId,
        tokenHash: this.hashToken(raw),
        familyId: family,
        expiresAt,
        ip: meta.ip,
        userAgent: meta.userAgent?.slice(0, 300),
      },
    });
    return { raw, familyId: family };
  }

  /**
   * Rotate a refresh token. Reuse of an already-rotated/revoked token
   * revokes the entire family (defense against stolen refresh cookies).
   */
  async rotateRefreshToken(
    raw: string,
    meta: { ip?: string; userAgent?: string },
  ): Promise<{ userId: string; familyId: string; newRaw: string }> {
    const tokenHash = this.hashToken(raw);
    const stored = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: { user: { include: { tenant: true } } },
    });
    if (!stored) {
      throw new UnauthorizedException({ code: 'REFRESH_INVALID', message: 'Session expired — sign in again' });
    }
    if (stored.revokedAt) {
      // Token replay → assume theft and kill every session in the family.
      await this.prisma.refreshToken.updateMany({
        where: { familyId: stored.familyId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      throw new UnauthorizedException({
        code: 'REFRESH_REUSED',
        message: 'Session replay detected — all sessions were revoked for your safety',
      });
    }
    if (stored.expiresAt < new Date() || stored.user.status !== 'ACTIVE') {
      throw new UnauthorizedException({ code: 'REFRESH_INVALID', message: 'Session expired — sign in again' });
    }
    if (stored.user.tenant.status === 'SUSPENDED') {
      throw new UnauthorizedException({ code: 'TENANT_SUSPENDED', message: 'Account suspended' });
    }

    const newRaw = randomBytes(48).toString('base64url');
    const expiresAt = new Date(Date.now() + this.env.refreshTokenTtlDays * 24 * 3600 * 1000);
    await this.prisma.$transaction([
      this.prisma.refreshToken.update({
        where: { id: stored.id },
        data: { revokedAt: new Date() },
      }),
      this.prisma.refreshToken.create({
        data: {
          userId: stored.userId,
          tokenHash: this.hashToken(newRaw),
          familyId: stored.familyId,
          expiresAt,
          ip: meta.ip,
          userAgent: meta.userAgent?.slice(0, 300),
        },
      }),
    ]);
    return { userId: stored.userId, familyId: stored.familyId, newRaw };
  }

  async revokeByRaw(raw: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { tokenHash: this.hashToken(raw), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async revokeAllForUser(userId: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  // ----------------------------------------------------------------- cookies

  setAuthCookies(res: Response, accessToken: string, refreshToken: string): void {
    const common = {
      httpOnly: true,
      secure: this.env.cookieSecure,
      sameSite: 'lax' as const,
      domain: this.env.cookieDomain || undefined,
    };
    res.cookie(ACCESS_TOKEN_COOKIE, accessToken, {
      ...common,
      maxAge: this.env.jwtAccessTtlSeconds * 1000,
      path: '/',
    });
    // Refresh cookie is path-scoped: only ever sent to /v1/auth endpoints.
    res.cookie(REFRESH_TOKEN_COOKIE, refreshToken, {
      ...common,
      maxAge: this.env.refreshTokenTtlDays * 24 * 3600 * 1000,
      path: '/v1/auth',
    });
  }

  clearAuthCookies(res: Response): void {
    const common = {
      httpOnly: true,
      secure: this.env.cookieSecure,
      sameSite: 'lax' as const,
      domain: this.env.cookieDomain || undefined,
    };
    res.clearCookie(ACCESS_TOKEN_COOKIE, { ...common, path: '/' });
    res.clearCookie(REFRESH_TOKEN_COOKIE, { ...common, path: '/v1/auth' });
  }

  /** Constant-time comparison helper (used by webhook signature checks too). */
  safeEqual(a: string, b: string): boolean {
    const ba = Buffer.from(a);
    const bb = Buffer.from(b);
    if (ba.length !== bb.length) return false;
    return timingSafeEqual(ba, bb);
  }
}
