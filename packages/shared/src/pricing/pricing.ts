/**
 * Subscription pricing & configurable discount engine.
 *
 * Business rules (owner-confirmed defaults; every number is configurable):
 *  - Plans: 5 users / 500 EGP, 12 users / 1,000 EGP, 30 users / 2,500 EGP.
 *  - Extra users above the 30-user plan cost EXTRA_USER_PRICE_EGP/month each.
 *  - Duration discounts (first purchase only): 6 months 16%, 12 months 20%.
 *  - Volume discounts: 35+ users 10%, 100+ users 15% (configurable), 1000+ 23%.
 *
 * IMPORTANT: duration and volume discounts are NEVER stacked. The engine
 * applies the single highest eligible percentage. `firstTimeDiscountUsed`
 * is enforced server-side per tenant before this function is even called
 * with firstTime=true.
 */

export interface VolumeTier {
  minUsers: number;
  pct: number;
}

export interface PricingConfig {
  /** months → discount pct, e.g. { 6: 0.16, 12: 0.20 } — first purchase only */
  durationDiscounts: Record<number, number>;
  /** ordered highest-first; the highest tier with users >= minUsers wins */
  volumeTiers: VolumeTier[];
  extraUserPriceEgp: number;
  extraUserThreshold: number;
}

export const DEFAULT_PRICING_CONFIG: PricingConfig = {
  durationDiscounts: { 6: 0.16, 12: 0.2 },
  volumeTiers: [
    { minUsers: 1000, pct: 0.23 },
    { minUsers: 100, pct: 0.15 },
    { minUsers: 35, pct: 0.1 },
  ],
  extraUserPriceEgp: 100,
  extraUserThreshold: 30,
};

export type PricingErrorCode =
  | 'INVALID_MONTHS'
  | 'INVALID_USERS'
  | 'USERS_OVER_PLAN_LIMIT';

export interface PricingInput {
  planMonthlyEgp: number;
  months: number;
  users: number;
  planUserLimit: number;
  allowExtraUsers: boolean;
  /** true only when the tenant has never used a first-time duration discount */
  firstTime: boolean;
  config?: Partial<PricingConfig>;
}

export interface PricingBreakdown {
  currency: 'EGP';
  planMonthlyEgp: number;
  months: number;
  users: number;
  extraUsers: number;
  extraUserFeeMonthlyEgp: number;
  subtotalEgp: number;
  durationDiscountPct: number;
  volumeDiscountPct: number;
  /** the single highest eligible discount actually applied */
  appliedDiscountPct: number;
  discountEgp: number;
  totalEgp: number;
  firstTimeDiscountApplied: boolean;
}

export class PricingError extends Error {
  constructor(public readonly code: PricingErrorCode, message: string) {
    super(message);
    this.name = 'PricingError';
  }
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function calcSubscriptionPrice(input: PricingInput): PricingBreakdown {
  const cfg: PricingConfig = {
    ...DEFAULT_PRICING_CONFIG,
    ...input.config,
    volumeTiers: input.config?.volumeTiers ?? DEFAULT_PRICING_CONFIG.volumeTiers,
  };
  const allowedMonths = [1, ...Object.keys(cfg.durationDiscounts).map(Number)];
  if (!allowedMonths.includes(input.months)) {
    throw new PricingError('INVALID_MONTHS', `Duration must be one of: ${allowedMonths.join(', ')} months`);
  }
  if (!Number.isInteger(input.users) || input.users < 1) {
    throw new PricingError('INVALID_USERS', 'users must be a positive integer');
  }
  if (input.users > input.planUserLimit && !input.allowExtraUsers) {
    throw new PricingError(
      'USERS_OVER_PLAN_LIMIT',
      `This plan is limited to ${input.planUserLimit} users. Extra users are only available on the 30-user plan.`,
    );
  }

  const extraUsers = input.allowExtraUsers
    ? Math.max(0, input.users - cfg.extraUserThreshold)
    : 0;
  const extraUserFeeMonthlyEgp = extraUsers * cfg.extraUserPriceEgp;
  const subtotalEgp = (input.planMonthlyEgp + extraUserFeeMonthlyEgp) * input.months;

  // Duration discount — first purchase only, never stacked with volume.
  const durationDiscountPct = input.firstTime ? (cfg.durationDiscounts[input.months] ?? 0) : 0;

  // Volume discount — highest eligible tier.
  const volumeDiscountPct = cfg.volumeTiers
    .filter((t) => input.users >= t.minUsers)
    .reduce((max, t) => Math.max(max, t.pct), 0);

  const appliedDiscountPct = Math.max(durationDiscountPct, volumeDiscountPct);
  const discountEgp = round2(subtotalEgp * appliedDiscountPct);
  const totalEgp = round2(subtotalEgp - discountEgp);

  return {
    currency: 'EGP',
    planMonthlyEgp: input.planMonthlyEgp,
    months: input.months,
    users: input.users,
    extraUsers,
    extraUserFeeMonthlyEgp,
    subtotalEgp,
    durationDiscountPct,
    volumeDiscountPct,
    appliedDiscountPct,
    discountEgp,
    totalEgp,
    firstTimeDiscountApplied: durationDiscountPct > 0,
  };
}
