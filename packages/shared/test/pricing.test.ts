import { describe, expect, it } from 'vitest';
import { calcSubscriptionPrice, PricingError } from '../src/pricing/pricing';

const base = { planMonthlyEgp: 2500, planUserLimit: 30, allowExtraUsers: true, firstTime: true };

describe('calcSubscriptionPrice — base plans', () => {
  it('1 month, no discount, no extra users', () => {
    const r = calcSubscriptionPrice({ ...base, months: 1, users: 30 });
    expect(r.totalEgp).toBe(2500);
    expect(r.appliedDiscountPct).toBe(0);
    expect(r.extraUsers).toBe(0);
  });

  it('6 months with first-time duration discount 16%', () => {
    const r = calcSubscriptionPrice({ ...base, months: 6, users: 30 });
    expect(r.subtotalEgp).toBe(15000);
    expect(r.durationDiscountPct).toBe(0.16);
    expect(r.discountEgp).toBe(2400);
    expect(r.totalEgp).toBe(12600);
    expect(r.firstTimeDiscountApplied).toBe(true);
  });

  it('12 months with first-time duration discount 20%', () => {
    const r = calcSubscriptionPrice({ ...base, months: 12, users: 30 });
    expect(r.subtotalEgp).toBe(30000);
    expect(r.discountEgp).toBe(6000);
    expect(r.totalEgp).toBe(24000);
  });

  it('duration discount is NOT applied when not first time', () => {
    const r = calcSubscriptionPrice({ ...base, months: 6, users: 30, firstTime: false });
    expect(r.durationDiscountPct).toBe(0);
    expect(r.totalEgp).toBe(15000);
  });
});

describe('calcSubscriptionPrice — extra users', () => {
  it('users above 30 cost 100 EGP/month each', () => {
    const r = calcSubscriptionPrice({ ...base, months: 1, users: 35 });
    expect(r.extraUsers).toBe(5);
    expect(r.extraUserFeeMonthlyEgp).toBe(500);
    expect(r.subtotalEgp).toBe(3000);
  });

  it('extra users are billed for the whole duration (volume 10% applies at 40 users)', () => {
    const r = calcSubscriptionPrice({ ...base, months: 12, users: 40, firstTime: false });
    expect(r.extraUsers).toBe(10);
    expect(r.subtotalEgp).toBe((2500 + 1000) * 12);
    expect(r.volumeDiscountPct).toBe(0.1); // 40 users ≥ 35
    expect(r.totalEgp).toBe(37800);
  });

  it('rejects users above the limit when the plan does not allow extras', () => {
    expect(() =>
      calcSubscriptionPrice({ planMonthlyEgp: 500, planUserLimit: 5, allowExtraUsers: false, firstTime: true, months: 1, users: 6 }),
    ).toThrow(PricingError);
    expect(() =>
      calcSubscriptionPrice({ planMonthlyEgp: 500, planUserLimit: 5, allowExtraUsers: false, firstTime: true, months: 1, users: 6 }),
    ).toThrowError(/limited to 5 users/);
  });
});

describe('calcSubscriptionPrice — volume discounts', () => {
  it('34 users → no volume discount', () => {
    const r = calcSubscriptionPrice({ ...base, months: 1, users: 34, firstTime: false });
    expect(r.volumeDiscountPct).toBe(0);
  });

  it('35 users → 10% volume discount', () => {
    const r = calcSubscriptionPrice({ ...base, months: 1, users: 35, firstTime: false });
    expect(r.volumeDiscountPct).toBe(0.1);
    // subtotal 2500 + 500 extra = 3000 → discount 300
    expect(r.discountEgp).toBe(300);
    expect(r.totalEgp).toBe(2700);
  });

  it('100 users → 15% volume discount', () => {
    const r = calcSubscriptionPrice({ ...base, months: 1, users: 100, firstTime: false });
    expect(r.volumeDiscountPct).toBe(0.15);
    // 2500 + 70*100 = 9500 → 1425 discount
    expect(r.totalEgp).toBe(8075);
  });

  it('1000 users → 23% volume discount', () => {
    const r = calcSubscriptionPrice({ ...base, months: 1, users: 1000, firstTime: false });
    expect(r.volumeDiscountPct).toBe(0.23);
  });
});

describe('calcSubscriptionPrice — discounts never stack', () => {
  it('first-time 20% duration beats 10% volume → applies 20% only', () => {
    const r = calcSubscriptionPrice({ ...base, months: 12, users: 35 });
    expect(r.durationDiscountPct).toBe(0.2);
    expect(r.volumeDiscountPct).toBe(0.1);
    expect(r.appliedDiscountPct).toBe(0.2);
    // subtotal = (2500 + 500) * 12 = 36000 → discount 7200
    expect(r.discountEgp).toBe(7200);
    expect(r.totalEgp).toBe(28800);
  });

  it('volume 23% beats first-time 20% duration → applies 23% only', () => {
    const r = calcSubscriptionPrice({ ...base, months: 12, users: 1000 });
    expect(r.appliedDiscountPct).toBe(0.23);
    const subtotal = r.subtotalEgp;
    expect(r.totalEgp).toBe(Math.round((subtotal * 0.77) * 100) / 100);
  });

  it('volume discount applies even for repeat customers', () => {
    const r = calcSubscriptionPrice({ ...base, months: 1, users: 35, firstTime: false });
    expect(r.appliedDiscountPct).toBe(0.1);
  });
});

describe('calcSubscriptionPrice — validation', () => {
  it('rejects invalid durations', () => {
    expect(() => calcSubscriptionPrice({ ...base, months: 3, users: 30 })).toThrow(PricingError);
    expect(() => calcSubscriptionPrice({ ...base, months: 0, users: 30 })).toThrow(PricingError);
  });

  it('rejects invalid user counts', () => {
    expect(() => calcSubscriptionPrice({ ...base, months: 1, users: 0 })).toThrow(PricingError);
    expect(() => calcSubscriptionPrice({ ...base, months: 1, users: -5 })).toThrow(PricingError);
  });

  it('is configurable via custom tiers', () => {
    const r = calcSubscriptionPrice({
      ...base, months: 1, users: 100, firstTime: false,
      config: { volumeTiers: [{ minUsers: 100, pct: 0.2 }] },
    });
    expect(r.volumeDiscountPct).toBe(0.2);
  });
});
