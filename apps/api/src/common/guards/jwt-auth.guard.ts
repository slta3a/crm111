import {
  CanActivate,
  ExecutionContext,
  HttpException,
  Injectable,
  UnauthorizedException,
  ForbiddenException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { Request, Response } from 'express';
import { PrismaService } from '../prisma/prisma.module';
import { EnvService } from '../../config/env.service';
import { hasPermission, type Permission, type Role } from '@insent/shared';
import {
  ALLOW_WHEN_INACTIVE_KEY,
  AuthUser,
  IS_PUBLIC_KEY,
  REQUIRE_ANY_PERMISSIONS_KEY,
  REQUIRE_PERMISSIONS_KEY,
} from '../decorators/auth.decorators';

export const ACCESS_TOKEN_COOKIE = 'insent_at';

export interface AccessTokenPayload {
  sub: string; // userId
  tid: string; // tenantId
  role: Role;
  fam: string; // refresh token family id (for session identification)
  aud: 'insent-app';
  iss: 'insent';
}

/**
 * Global authentication guard.
 *
 *  1. Verifies the short-lived access JWT (cookie or Authorization header).
 *  2. Loads the user and tenant FRESH from the database on every request —
 *     deactivation, role changes and suspensions take effect immediately.
 *  3. Enforces subscription state: a suspended tenant loses all access;
 *     an expired trial/subscription keeps read-only access plus the
 *     billing/support endpoints so the customer can pay.
 *  4. Enforces the RBAC permission matrix server-side (never trusts the
 *     client — permissions come from the user's role in the database).
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
    private readonly env: EnvService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<Request & { user?: AuthUser }>();

    const token = this.extractToken(request);
    if (!token) throw new UnauthorizedException({ code: 'UNAUTHENTICATED', message: 'Authentication required' });

    let payload: AccessTokenPayload;
    try {
      payload = await this.jwt.verifyAsync<AccessTokenPayload>(token, {
        secret: this.env.jwtAccessSecret,
        audience: 'insent-app',
        issuer: 'insent',
      });
    } catch {
      throw new UnauthorizedException({ code: 'TOKEN_INVALID', message: 'Session expired or invalid — please sign in again' });
    }

    // Session-family validity: every access token belongs to a refresh-token
    // family. When the family is revoked (logout, password change, replay
    // detection), access dies immediately — not just after JWT expiry.
    const activeSession = await this.prisma.refreshToken.findFirst({
      where: { familyId: payload.fam, userId: payload.sub, revokedAt: null },
      select: { id: true },
    });
    if (!activeSession) {
      throw new UnauthorizedException({ code: 'SESSION_REVOKED', message: 'Session was revoked — please sign in again' });
    }

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      include: {
        tenant: { include: { subscription: { include: { plan: true } }, trialUsage: true } },
      },
    });
    if (!user || user.status !== 'ACTIVE') {
      throw new UnauthorizedException({ code: 'ACCOUNT_INACTIVE', message: 'Account is inactive' });
    }
    if (user.tenantId !== payload.tid) {
      // Token/tenant mismatch — treat as invalid session.
      throw new UnauthorizedException({ code: 'TOKEN_INVALID', message: 'Invalid session' });
    }

    const tenant = user.tenant;
    if (tenant.status === 'SUSPENDED') {
      throw new HttpException(
        { code: 'TENANT_SUSPENDED', message: 'This account is suspended. Please contact support.' },
        403,
      );
    }

    // Effective subscription state (recomputed live; expiry jobs keep rows in sync).
    const now = new Date();
    const sub = tenant.subscription;
    const trialActive =
      (sub?.status === 'TRIAL' || tenant.status === 'TRIAL') && tenant.trialEndsAt > now;
    const paidActive = sub?.status === 'ACTIVE' && !!sub.expiresAt && sub.expiresAt > now;
    const subscriptionActive = trialActive || paidActive;

    const allowInactive = this.reflector.getAllAndOverride<boolean>(ALLOW_WHEN_INACTIVE_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!subscriptionActive && !allowInactive) {
      const method = request.method.toUpperCase();
      const readOnly = method === 'GET' || method === 'HEAD' || method === 'OPTIONS';
      if (!readOnly) {
        throw new HttpException(
          {
            code: 'SUBSCRIPTION_INACTIVE',
            message: 'Your subscription is inactive. Please activate your subscription to continue.',
          },
          402,
        );
      }
    }

    request.user = {
      id: user.id,
      tenantId: user.tenantId,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      managerId: user.managerId,
      permissions: [], // populated below
      tenantStatus: tenant.status,
      subscriptionActive,
      locale: tenant.locale,
    } satisfies AuthUser;

    return true;
  }

  private extractToken(request: Request & { user?: AuthUser }): string | null {
    const header = request.headers.authorization;
    if (header?.startsWith('Bearer ')) return header.slice(7);
    const cookie = request.cookies?.[ACCESS_TOKEN_COOKIE];
    return cookie ?? null;
  }
}

/**
 * Global RBAC guard — enforces @RequirePermissions(...) (ALL listed) and
 * @RequireAnyPermissions(...) (at least one) server-side.
 * Hiding buttons in the UI is never the security mechanism.
 */
@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<Permission[]>(REQUIRE_PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const requiredAny = this.reflector.getAllAndOverride<Permission[]>(REQUIRE_ANY_PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    // No permission requirement (public or simply authenticated) → allow.
    if ((!required || required.length === 0) && (!requiredAny || requiredAny.length === 0)) {
      return true;
    }

    const request = context.switchToHttp().getRequest<{ user?: AuthUser }>();
    const user = request.user;
    if (!user) return false;
    if (!required || required.length === 0) {
      // OR-semantics branch
      const hasAny = requiredAny!.some((p) => hasPermission(user.role, p));
      if (!hasAny) {
        throw new ForbiddenException({
          code: 'PERMISSION_DENIED',
          message: `Your role (${user.role}) is not allowed to perform this action.`,
          details: { requiredAnyPermissions: requiredAny },
        });
      }
      return true;
    }

    const missing = required.filter((p) => !hasPermission(user.role, p));
    if (missing.length > 0) {
      throw new ForbiddenException({
        code: 'PERMISSION_DENIED',
        message: `Your role (${user.role}) is not allowed to perform this action.`,
        details: { missingPermissions: missing },
      });
    }
    return true;
  }
}
