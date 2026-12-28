import { describe, expect, it } from 'vitest';
import { availableCandidates, isDormant, isSlaBreached, pickAssignee, type DistributionCandidate } from '../src/distribution/distribution';

function cand(userId: string, over: Partial<DistributionCandidate> = {}): DistributionCandidate {
  return { userId, active: true, dailyQuota: 10, dailyAssigned: 0, weight: 1, ...over };
}

describe('availableCandidates', () => {
  it('filters inactive and over-quota candidates', () => {
    const pool = [
      cand('a', { dailyAssigned: 10 }),
      cand('b', { active: false }),
      cand('c'),
    ];
    expect(availableCandidates(pool, true).map((c) => c.userId)).toEqual(['c']);
  });

  it('keeps over-quota candidates when quotas are not respected', () => {
    const pool = [cand('a', { dailyAssigned: 10 }), cand('b', { active: false })];
    expect(availableCandidates(pool, false).map((c) => c.userId)).toEqual(['a']);
  });
});

describe('pickAssignee — ROUND_ROBIN', () => {
  const pool = [cand('a'), cand('b'), cand('c')];

  it('rotates after the last assigned user', () => {
    expect(pickAssignee(pool, { strategy: 'ROUND_ROBIN', lastAssignedUserId: 'a' })).toBe('b');
    expect(pickAssignee(pool, { strategy: 'ROUND_ROBIN', lastAssignedUserId: 'b' })).toBe('c');
    expect(pickAssignee(pool, { strategy: 'ROUND_ROBIN', lastAssignedUserId: 'c' })).toBe('a');
  });

  it('starts at the first candidate when no history exists', () => {
    expect(pickAssignee(pool, { strategy: 'ROUND_ROBIN' })).toBe('a');
  });

  it('restarts from the top when the last assignee left the pool', () => {
    expect(pickAssignee(pool, { strategy: 'ROUND_ROBIN', lastAssignedUserId: 'z' })).toBe('a');
  });

  it('skips candidates that are over quota or inactive', () => {
    const pool2 = [cand('a', { dailyAssigned: 10 }), cand('b', { active: false }), cand('c')];
    expect(pickAssignee(pool2, { strategy: 'ROUND_ROBIN', lastAssignedUserId: 'c' })).toBe('c');
    expect(pickAssignee(pool2, { strategy: 'ROUND_ROBIN', lastAssignedUserId: 'a' })).toBe('c');
  });

  it('returns null when nobody is available', () => {
    const pool2 = [cand('a', { dailyAssigned: 10 }), cand('b', { active: false })];
    expect(pickAssignee(pool2, { strategy: 'ROUND_ROBIN' })).toBeNull();
  });
});

describe('pickAssignee — WEIGHTED', () => {
  it('never picks unavailable candidates', () => {
    const pool = [cand('a', { active: false, weight: 999 }), cand('b', { weight: 1 })];
    for (let i = 0; i < 20; i++) {
      expect(pickAssignee(pool, { strategy: 'WEIGHTED' })).toBe('b');
    }
  });

  it('picks among the available weighted pool', () => {
    const pool = [cand('a'), cand('b')];
    const picked = new Set<string>();
    for (let i = 0; i < 50; i++) picked.add(pickAssignee(pool, { strategy: 'WEIGHTED' })!);
    expect(picked.size).toBe(2);
  });

  it('returns null on an empty pool', () => {
    expect(pickAssignee([], { strategy: 'WEIGHTED' })).toBeNull();
  });
});

describe('SLA & dormancy', () => {
  it('detects SLA breach for an uncontacted lead', () => {
    const createdAt = new Date(Date.now() - 25 * 3600 * 1000);
    expect(isSlaBreached({ createdAt, lastContactedAt: null, slaHours: 24 })).toBe(true);
    expect(isSlaBreached({ createdAt, lastContactedAt: null, slaHours: 48 })).toBe(false);
  });

  it('measures SLA from the last contact, not creation', () => {
    const createdAt = new Date(Date.now() - 100 * 3600 * 1000);
    const contacted = new Date(Date.now() - 10 * 3600 * 1000);
    expect(isSlaBreached({ createdAt, lastContactedAt: contacted, slaHours: 24 })).toBe(false);
  });

  it('detects dormant leads', () => {
    const last = new Date(Date.now() - 15 * 24 * 3600 * 1000);
    expect(isDormant({ lastActivityAt: last, inactiveDays: 14 })).toBe(true);
    expect(isDormant({ lastActivityAt: last, inactiveDays: 30 })).toBe(false);
  });
});
