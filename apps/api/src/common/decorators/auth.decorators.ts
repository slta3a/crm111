import { Injectable } from '@nestjs/common';
import { SetMetadata, createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { Permission, Role } from '@insent/shared';

export const IS_PUBLIC_KEY = 'isPublic';
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

export const REQUIRE_PERMISSIONS_KEY = 'requirePermissions';
export const RequirePermissions = (...permissions: Permission[]) =>
  SetMetadata(REQUIRE_PERMISSIONS_KEY, permissions);

export const REQUIRE_ANY_PERMISSIONS_KEY = 'requireAnyPermissions';
/** Passes when the role holds at least ONE of the listed permissions. */
export const RequireAnyPermissions = (...permissions: Permission[]) =>
  SetMetadata(REQUIRE_ANY_PERMISSIONS_KEY, permissions);

/** Endpoints allowed even with an expired trial/subscription (billing, support). */
export const ALLOW_WHEN_INACTIVE_KEY = 'allowWhenInactive';
export const AllowWhenInactive = () => SetMetadata(ALLOW_WHEN_INACTIVE_KEY, true);

export interface AuthUser {
  id: string;
  tenantId: string;
  email: string;
  fullName: string;
  role: Role;
  managerId: string | null;
  permissions: Permission[];
  tenantStatus: 'TRIAL' | 'ACTIVE' | 'SUSPENDED' | 'EXPIRED';
  subscriptionActive: boolean;
  locale: string;
}

export const CURRENT_USER_KEY = 'insentCurrentUser';

export const CurrentUser = createParamDecorator(
  (data: keyof AuthUser | undefined, ctx: ExecutionContext): AuthUser | unknown => {
    const request = ctx.switchToHttp().getRequest();
    const user = request.user as AuthUser;
    return data ? user?.[data] : user;
  },
);
