import { describe, expect, it } from 'vitest';
import { hasPermission, permissionsForRole } from '../src/permissions/permissions';

describe('RBAC permission matrix', () => {
  it('COMPANY_ADMIN holds every permission', () => {
    expect(hasPermission('COMPANY_ADMIN', 'billing.manage')).toBe(true);
    expect(hasPermission('COMPANY_ADMIN', 'settings.manage')).toBe(true);
    expect(hasPermission('COMPANY_ADMIN', 'team.manage')).toBe(true);
    expect(hasPermission('COMPANY_ADMIN', 'audit.view.company')).toBe(true);
  });

  it('MANAGER can manage the team pipeline but not billing/settings', () => {
    expect(hasPermission('MANAGER', 'leads.assign')).toBe(true);
    expect(hasPermission('MANAGER', 'leads.export')).toBe(true);
    expect(hasPermission('MANAGER', 'team.create.sales')).toBe(true);
    expect(hasPermission('MANAGER', 'reports.view')).toBe(true);
    expect(hasPermission('MANAGER', 'billing.manage')).toBe(false);
    expect(hasPermission('MANAGER', 'billing.view')).toBe(false);
    expect(hasPermission('MANAGER', 'settings.manage')).toBe(false);
    expect(hasPermission('MANAGER', 'team.create.manager')).toBe(false);
    expect(hasPermission('MANAGER', 'integrations.manage')).toBe(false);
    expect(hasPermission('MANAGER', 'audit.view.company')).toBe(false);
  });

  it('SALES can work their own leads but cannot export or see raw phones', () => {
    expect(hasPermission('SALES', 'leads.view')).toBe(true);
    expect(hasPermission('SALES', 'leads.update.status')).toBe(true);
    expect(hasPermission('SALES', 'leads.notes.create')).toBe(true);
    expect(hasPermission('SALES', 'tasks.create')).toBe(true);
    expect(hasPermission('SALES', 'leads.export')).toBe(false);
    expect(hasPermission('SALES', 'leads.import')).toBe(false);
    expect(hasPermission('SALES', 'leads.view.full_phone')).toBe(false);
    expect(hasPermission('SALES', 'leads.assign')).toBe(false);
    expect(hasPermission('SALES', 'leads.delete')).toBe(false);
    expect(hasPermission('SALES', 'team.view')).toBe(false);
    expect(hasPermission('SALES', 'billing.view')).toBe(false);
  });

  it('unknown roles have no permissions', () => {
    // @ts-expect-error — deliberately invalid role
    expect(hasPermission('HACKER', 'leads.view')).toBe(false);
  });

  it('manager permission list is a subset of admin', () => {
    const admin = new Set(permissionsForRole('COMPANY_ADMIN'));
    for (const p of permissionsForRole('MANAGER')) expect(admin.has(p)).toBe(true);
    const manager = new Set(permissionsForRole('MANAGER'));
    for (const p of permissionsForRole('SALES')) expect(manager.has(p)).toBe(true);
  });
});
