import { describe, expect, it } from 'vitest';
import { canonicalJson, computeAuditHash, verifyAuditHash } from '../src/audit/audit';

const entry = {
  tenantId: 't-1',
  actorType: 'USER' as const,
  actorId: 'u-1',
  action: 'lead.reassigned',
  entity: 'lead',
  entityId: 'l-1',
  before: { assignedSalesId: 'u-1' },
  after: { assignedSalesId: 'u-2' },
  createdAt: '2026-01-01T00:00:00.000Z',
};

describe('canonicalJson', () => {
  it('is deterministic regardless of key order', () => {
    expect(canonicalJson({ b: 1, a: 2 })).toBe(canonicalJson({ a: 2, b: 1 }));
  });

  it('serializes nested structures stably', () => {
    expect(canonicalJson({ x: [{ z: 1, y: 2 }] })).toBe('{"x":[{"y":2,"z":1}]}');
  });
});

describe('computeAuditHash', () => {
  it('is deterministic for identical entries', () => {
    expect(computeAuditHash('pepper', entry)).toBe(computeAuditHash('pepper', entry));
  });

  it('changes when any field changes (tamper detection)', () => {
    const h = computeAuditHash('pepper', entry);
    expect(computeAuditHash('pepper', { ...entry, after: { assignedSalesId: 'u-3' } })).not.toBe(h);
    expect(computeAuditHash('other-pepper', entry)).not.toBe(h);
  });

  it('handles nulls consistently', () => {
    const e2 = { ...entry, before: null, entityId: null };
    const e3 = { ...entry, before: undefined, entityId: undefined };
    expect(computeAuditHash('p', e2)).toBe(computeAuditHash('p', e3));
  });
});

describe('verifyAuditHash', () => {
  it('verifies a genuine hash and rejects a forged one', () => {
    const hash = computeAuditHash('pepper', entry);
    expect(verifyAuditHash('pepper', entry, hash)).toBe(true);
    expect(verifyAuditHash('wrong-pepper', entry, hash)).toBe(false);
    expect(verifyAuditHash('pepper', { ...entry, action: 'lead.deleted' }, hash)).toBe(false);
  });
});
