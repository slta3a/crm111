import { describe, expect, it } from 'vitest';
import { canImportExport, trialStatus, TRIAL_DAYS, TRIAL_IMPORT_EXPORT_LIMIT } from '../src/trial/trial';

describe('trialStatus', () => {
  it('reports days left for an active trial', () => {
    const endsAt = new Date(Date.now() + 5 * 24 * 3600 * 1000 + 3600 * 1000);
    const s = trialStatus(endsAt);
    expect(s.active).toBe(true);
    expect(s.expired).toBe(false);
    expect(s.daysLeft).toBe(6);
  });

  it('reports an expired trial', () => {
    const s = trialStatus(new Date(Date.now() - 1000));
    expect(s.active).toBe(false);
    expect(s.expired).toBe(true);
    expect(s.daysLeft).toBe(0);
  });

  it('uses the configured 14-day length', () => {
    expect(TRIAL_DAYS).toBe(14);
    expect(TRIAL_IMPORT_EXPORT_LIMIT).toBe(2);
  });
});

describe('canImportExport', () => {
  const base = { hasRolePermission: true, subscriptionActive: false, trialActive: true };

  it('allows the first two operations during the trial', () => {
    expect(canImportExport({ ...base, importExportCount: 0 })).toEqual({ allowed: true });
    expect(canImportExport({ ...base, importExportCount: 1 })).toEqual({ allowed: true });
  });

  it('blocks the third combined operation', () => {
    const r = canImportExport({ ...base, importExportCount: 2 });
    expect(r.allowed).toBe(false);
    expect(r.reason).toBe('TRIAL_LIMIT_REACHED');
  });

  it('blocks when the role lacks the permission (e.g. SALES export)', () => {
    const r = canImportExport({ ...base, hasRolePermission: false, importExportCount: 0 });
    expect(r.allowed).toBe(false);
    expect(r.reason).toBe('ROLE_FORBIDDEN');
  });

  it('blocks everything when trial expired without payment', () => {
    const r = canImportExport({ ...base, trialActive: false, importExportCount: 0 });
    expect(r.allowed).toBe(false);
    expect(r.reason).toBe('SUBSCRIPTION_INACTIVE');
  });

  it('restores unlimited access with an active paid subscription', () => {
    const r = canImportExport({ ...base, subscriptionActive: true, importExportCount: 99 });
    expect(r.allowed).toBe(true);
  });

  it('blocks inactive subscription even with role permission', () => {
    const r = canImportExport({ hasRolePermission: true, subscriptionActive: false, trialActive: false, importExportCount: 0 });
    expect(r.allowed).toBe(false);
    expect(r.reason).toBe('SUBSCRIPTION_INACTIVE');
  });
});
