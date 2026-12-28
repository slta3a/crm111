/**
 * Smart lead distribution — pure assignment strategies.
 *
 * Used by the distribution service when automatic assignment is enabled
 * and by the SLA reassignment job. Pure functions → fully unit tested.
 */

export type DistributionStrategy = 'ROUND_ROBIN' | 'WEIGHTED';

export interface DistributionCandidate {
  userId: string;
  active: boolean;
  /** max leads per day for this user */
  dailyQuota: number;
  /** leads already assigned today */
  dailyAssigned: number;
  /** relative weight for WEIGHTED strategy */
  weight: number;
}

export interface PickOptions {
  strategy: DistributionStrategy;
  /** user who received the previous assignment (for round-robin rotation) */
  lastAssignedUserId?: string | null;
  /** ignore daily quotas (e.g. manual distribution) */
  respectQuotas?: boolean;
}

/** Candidates still under their daily quota, in the given order. */
export function availableCandidates(
  candidates: DistributionCandidate[],
  respectQuotas: boolean,
): DistributionCandidate[] {
  return candidates.filter(
    (c) => c.active && (!respectQuotas || c.dailyAssigned < c.dailyQuota),
  );
}

/**
 * Pick the next assignee. Returns the user id, or `null` when nobody is
 * available (all inactive or over quota) — the caller then leaves the lead
 * unassigned for manual handling and records the reason.
 */
export function pickAssignee(
  candidates: DistributionCandidate[],
  options: PickOptions,
): string | null {
  const respectQuotas = options.respectQuotas ?? true;
  const pool = availableCandidates(candidates, respectQuotas);
  if (pool.length === 0) return null;

  if (options.strategy === 'ROUND_ROBIN') {
    if (pool.length === 1) return pool[0].userId;
    const lastIdx = pool.findIndex((c) => c.userId === options.lastAssignedUserId);
    // no history (or last assignee left the pool) → start from the top
    if (lastIdx === -1) return pool[0].userId;
    const nextIdx = (lastIdx + 1) % pool.length;
    return pool[nextIdx].userId;
  }

  // WEIGHTED — random choice weighted by `weight` among available candidates.
  const total = pool.reduce((s, c) => s + Math.max(0, c.weight), 0);
  if (total <= 0) return pool[0].userId;
  let r = Math.random() * total;
  for (const c of pool) {
    r -= Math.max(0, c.weight);
    if (r <= 0) return c.userId;
  }
  return pool[pool.length - 1].userId;
}

/**
 * SLA breach check: a lead whose SLA (hours from creation to first contact)
 * has expired should be reassigned.
 */
export function isSlaBreached(params: {
  createdAt: Date;
  lastContactedAt?: Date | null;
  slaHours: number;
  now?: Date;
}): boolean {
  const reference = params.lastContactedAt ?? params.createdAt;
  const elapsedMs = (params.now ?? new Date()).getTime() - reference.getTime();
  return elapsedMs >= params.slaHours * 3600 * 1000;
}

/** Leads with no activity for `inactiveDays` are considered dormant. */
export function isDormant(params: {
  lastActivityAt: Date;
  inactiveDays: number;
  now?: Date;
}): boolean {
  const elapsedMs = (params.now ?? new Date()).getTime() - params.lastActivityAt.getTime();
  return elapsedMs >= params.inactiveDays * 24 * 3600 * 1000;
}
