import {
  CanActivate,
  ExecutionContext,
  Injectable,
  SetMetadata,
  UnauthorizedException,
  createParamDecorator,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { OwnerPrismaService } from './owner-prisma.module';
import { EnvService } from '../config/env.service';

export const IS_PUBLIC_KEY = 'owner:isPublic';
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

export const OWNER_ACCESS_COOKIE = 'insent_owner_at';
export const OWNER_REFRESH_COOKIE = 'insent_owner_rt';

export interface OwnerUser {
  id: string;
  email: string;
  fullName: string;
}

export interface OwnerTokenPayload {
  sub: string;
  aud: 'insent-owner';
  iss: 'insent';
  fam: string;
}

/**
 * Owner-console authentication guard.
 *
 *  - Audience `insent-owner` (a tenant-app token can NEVER pass here).
 *  - Short-lived tokens (default 10 min).
 *  - Session family validated against `owner_sessions` on every request —
 *    logout and password changes kill access immediately.
 */
@Injectable()
export class OwnerAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly prisma: OwnerPrismaService,
    private readonly env: EnvService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<Request & { ownerUser?: OwnerUser }>();
    const token = this.extractToken(request);
    if (!token) throw new UnauthorizedException({ code: 'UNAUTHENTICATED', message: 'Authentication required' });

    let payload: OwnerTokenPayload;
    try {
      payload = await this.jwt.verifyAsync<OwnerTokenPayload>(token, {
        secret: this.env.jwtSecret,
        audience: 'insent-owner',
        issuer: 'insent',
      });
    } catch {
      throw new UnauthorizedException({ code: 'TOKEN_INVALID', message: 'Session expired — sign in again' });
    }

    const activeSession = await this.prisma.ownerRefreshToken.findFirst({
      where: { familyId: payload.fam, ownerId: payload.sub, revokedAt: null },
      select: { id: true },
    });
    if (!activeSession) {
      throw new UnauthorizedException({ code: 'SESSION_REVOKED', message: 'Session was revoked' });
    }

    const owner = await this.prisma.ownerUser.findUnique({ where: { id: payload.sub } });
    if (!owner || owner.status !== 'ACTIVE') {
      throw new UnauthorizedException({ code: 'ACCOUNT_INACTIVE', message: 'Account is inactive' });
    }

    request.ownerUser = { id: owner.id, email: owner.email, fullName: owner.fullName };
    return true;
  }

  private extractToken(request: Request): string | null {
    const header = request.headers.authorization;
    if (header?.startsWith('Bearer ')) return header.slice(7);
    const cookie = request.cookies?.[OWNER_ACCESS_COOKIE];
    return cookie ?? null;
  }
}

export const CurrentOwner = createParamDecorator(
  (data: keyof OwnerUser | undefined, ctx: ExecutionContext): OwnerUser | string => {
    const request = ctx.switchToHttp().getRequest<{ ownerUser: OwnerUser }>();
    const owner = request.ownerUser;
    return data ? owner?.[data] : owner;
  },
);
