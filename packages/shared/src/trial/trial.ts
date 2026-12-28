/**
 * Free-trial rules.
 *
 * Every new company gets a 14-day trial with full core CRM access.
 * During the trial, at most TWO combined import/export operations of lead
 * data are allowed (imports + exports both count). Enforcement is
 * server-side: the API counts operations atomically before executing them,
 * so the limit cannot be bypassed from the client.
 */

export const TRIAL_DAYS = 14;
export const TRIAL_IMPORT_EXPORT_LIMIT = 2;

export interface TrialStatus {
  active: boolean;
  expired: boolean;
  daysLeft: number;
}

export function trialStatus(trialEndsAt: Date, now: Date = new Date()): TrialStatus {
  const msLeft = trialEndsAt.getTime() - now.getTime();
  const daysLeft = Math.ceil(msLeft / (24 * 3600 * 1000));
  return { active: msLeft > 0, expired: msLeft <= 0, daysLeft: Math.max(0, daysLeft) };
}

export type ImportExportDecision =
  | { allowed: true }
  | { allowed: false; reason: 'ROLE_FORBIDDEN' | 'TRIAL_LIMIT_REACHED' | 'SUBSCRIPTION_INACTIVE'; remaining: number };

/**
 * Decide whether an import/export may start.
 *  - paid active subscription → allowed (still subject to role permissions,
 *    checked separately by the caller)
 *  - active trial → allowed while importExportCount < TRIAL_IMPORT_EXPORT_LIMIT
 *  - expired trial / expired subscription → blocked
 */
export function canImportExport(params: {
  hasRolePermission: boolean;
  subscriptionActive: boolean;
  trialActive: boolean;
  importExportCount: number;
  limit?: number;
}): ImportExportDecision {
  const limit = params.limit ?? TRIAL_IMPORT_EXPORT_LIMIT;
  if (!params.hasRolePermission) {
    return { allowed: false, reason: 'ROLE_FORBIDDEN', remaining: 0 };
  }
  if (params.subscriptionActive) {
    return { allowed: true };
  }
  if (!params.trialActive) {
    return { allowed: false, reason: 'SUBSCRIPTION_INACTIVE', remaining: 0 };
  }
  const remaining = Math.max(0, limit - params.importExportCount);
  if (remaining <= 0) {
    return { allowed: false, reason: 'TRIAL_LIMIT_REACHED', remaining: 0 };
  }
  return { allowed: true };
}
