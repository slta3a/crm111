/**
 * Tamper-evident audit hashing.
 *
 * Every audit row stores HMAC-SHA256(pepper, canonical-entry). The pepper
 * lives only in server config, so an attacker who can edit the table cannot
 * forge a matching hash. Combined with database-level REVOKE UPDATE/DELETE
 * on `audit_logs`, the log is append-only and tamper-evident.
 */

import { createHmac } from 'node:crypto';

export interface AuditEntryInput {
  tenantId?: string | null;
  actorType: 'USER' | 'OWNER' | 'SYSTEM';
  actorId?: string | null;
  action: string;
  entity: string;
  entityId?: string | null;
  before?: unknown;
  after?: unknown;
  createdAt: string; // ISO
}

/** Deterministic JSON: recursively sorted keys, no insignificant whitespace. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const keys = Object.keys(value as Record<string, unknown>).sort();
  const body = keys
    .map((k) => `${JSON.stringify(k)}:${canonicalJson((value as Record<string, unknown>)[k])}`)
    .join(',');
  return `{${body}}`;
}

export function computeAuditHash(pepper: string, entry: AuditEntryInput): string {
  const canonical = canonicalJson({
    tenantId: entry.tenantId ?? null,
    actorType: entry.actorType,
    actorId: entry.actorId ?? null,
    action: entry.action,
    entity: entry.entity,
    entityId: entry.entityId ?? null,
    before: entry.before ?? null,
    after: entry.after ?? null,
    createdAt: entry.createdAt,
  });
  return createHmac('sha256', pepper).update(canonical).digest('hex');
}

/** Verify an audit row's stored hash. */
export function verifyAuditHash(pepper: string, entry: AuditEntryInput, storedHash: string): boolean {
  const expected = computeAuditHash(pepper, entry);
  if (expected.length !== storedHash.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) {
    diff |= expected.charCodeAt(i) ^ storedHash.charCodeAt(i);
  }
  return diff === 0;
}
