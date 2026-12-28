/**
 * RBAC permission matrix.
 *
 * Permissions are enforced SERVER-SIDE on every endpoint (guards + service
 * checks). The frontend receives the same matrix only to hide/disable UI —
 * never as a security mechanism.
 *
 * Beyond RBAC, row scope is ABAC:
 *   SALES   → only rows assigned to the user
 *   MANAGER → only rows of users they manage
 *   ADMIN   → whole tenant
 */

export type Role = 'COMPANY_ADMIN' | 'MANAGER' | 'SALES';

export const PERMISSIONS = [
  // leads
  'leads.view', 'leads.view.full_phone', 'leads.create', 'leads.update',
  'leads.update.status', 'leads.notes.create', 'leads.assign', 'leads.reassign',
  'leads.delete', 'leads.import', 'leads.export', 'leads.merge', 'leads.view.duplicates',
  // pipeline / tasks / calendar
  'pipeline.view', 'pipeline.manage',
  'tasks.view', 'tasks.create', 'tasks.update', 'tasks.complete', 'tasks.assign',
  'calendar.view', 'calendar.create', 'calendar.update', 'calendar.delete',
  // inventory
  'projects.view', 'projects.manage', 'units.view', 'units.manage', 'units.reserve',
  // marketing
  'campaigns.view', 'campaigns.manage', 'integrations.view', 'integrations.manage',
  'automations.view', 'automations.manage',
  // analytics
  'reports.view', 'analytics.view', 'ai.view', 'ai.request', 'calls.log',
  // goals
  'goals.view', 'goals.manage',
  // team
  'team.view', 'team.create.sales', 'team.create.manager', 'team.deactivate', 'team.manage',
  // billing / settings
  'billing.view', 'billing.manage', 'settings.manage',
  // audit & support & notifications
  'audit.view', 'audit.view.company', 'support.view', 'support.create',
  'notifications.view',
] as const;

export type Permission = (typeof PERMISSIONS)[number];

const ALL: Permission[] = [...PERMISSIONS];

/** MANAGER scope is additionally narrowed per-team by the service layer. */
const MANAGER_PERMS: Permission[] = [
  'leads.view', 'leads.create', 'leads.update', 'leads.update.status',
  'leads.notes.create', 'leads.assign', 'leads.reassign', 'leads.merge',
  'leads.view.duplicates', 'leads.import', 'leads.export',
  'pipeline.view', 'pipeline.manage',
  'tasks.view', 'tasks.create', 'tasks.update', 'tasks.complete', 'tasks.assign',
  'calendar.view', 'calendar.create', 'calendar.update', 'calendar.delete',
  'projects.view', 'units.view',
  'campaigns.view', 'automations.view', 'automations.manage',
  'reports.view', 'analytics.view', 'ai.view', 'calls.log',
  'goals.view', 'goals.manage',
  'team.view', 'team.create.sales',
  'support.view', 'support.create', 'notifications.view', 'audit.view',
];

const SALES_PERMS: Permission[] = [
  'leads.view', 'leads.update.status', 'leads.notes.create',
  'tasks.view', 'tasks.create', 'tasks.complete',
  'calendar.view', 'calendar.create', 'calendar.update', 'calendar.delete',
  'projects.view', 'units.view', 'pipeline.view',
  'reports.view', 'ai.view', 'calls.log',
  'goals.view', 'support.view', 'support.create', 'notifications.view',
];

export const ROLE_PERMISSIONS: Record<Role, ReadonlySet<Permission>> = {
  COMPANY_ADMIN: new Set(ALL),
  MANAGER: new Set(MANAGER_PERMS),
  SALES: new Set(SALES_PERMS),
};

export function hasPermission(role: Role, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role]?.has(permission) ?? false;
}

export function permissionsForRole(role: Role): Permission[] {
  return [...(ROLE_PERMISSIONS[role] ?? new Set<Permission>())];
}
