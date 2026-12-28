/**
 * CRITICAL WORKFLOW TESTS — authentication, multi-tenant isolation, RBAC/ABAC,
 * phone masking and session security — executed against a real PostgreSQL
 * with RLS policies active.
 */
import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { Client } from '../setup/client';
import { createTestApp, type TestClient } from '../setup/app-factory';
import { PrismaClient } from '@prisma/client';

let test: TestClient;
let prisma: PrismaClient;

const T1 = {
  companyName: 'Isolation Corp One',
  fullName: 'Admin One',
  email: 'admin.one@iso.test',
  password: 'Passw0rdSecure1',
  phone: '01000000001',
};
const T2 = {
  companyName: 'Isolation Corp Two',
  fullName: 'Admin Two',
  email: 'admin.two@iso.test',
  password: 'Passw0rdSecure2',
  phone: '01000000002',
};

beforeAll(async () => {
  test = await createTestApp();
  prisma = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL! } } });
});

afterAll(async () => {
  await prisma.$disconnect();
  await test.app.close();
});

describe('Authentication', () => {
  const c1 = new Client(() => test.server);

  it('registers a company and starts a 14-day trial', async () => {
    const res = await c1.register(T1);
    expect(res.status).toBe(201);
    expect(res.body.tenant.name).toBe(T1.companyName);
    expect(res.body.user.role).toBe('COMPANY_ADMIN');
    expect(res.body.permissions).toContain('leads.view');
    // session cookies issued
    expect(res.headers['set-cookie']).toBeDefined();
  });

  it('rejects weak passwords', async () => {
    const res = await request(test.server).post('/v1/auth/register').send({
      companyName: 'Weak Co',
      fullName: 'Weak',
      email: 'weak@iso.test',
      password: '123456',
    });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });

  it('prevents duplicate registration email', async () => {
    const res = await request(test.server).post('/v1/auth/register').send(T1);
    expect(res.status).toBe(409);
  });

  it('rejects wrong credentials with a uniform message', async () => {
    const res = await c1.login(T1.email, 'WrongPassword9');
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('LOGIN_FAILED');
  });

  it('locks the account after 5 failed attempts', async () => {
    const c = new Client(() => test.server);
    for (let i = 0; i < 5; i++) {
      await c.login(T1.email, 'WrongPassword9');
    }
    const locked = await c.login(T1.email, T1.password);
    expect(locked.status).toBe(423);
    expect(locked.body.code).toBe('ACCOUNT_LOCKED');
    // unlock directly for the rest of the suite
    const u = await prisma.user.findFirstOrThrow({ where: { email: T1.email } });
    await prisma.user.update({
      where: { id: u.id },
      data: { failedLoginAttempts: 0, lockedUntil: null },
    });
  });

  it('returns the current session via /auth/me', async () => {
    const res = await c1.get('/v1/auth/me');
    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe(T1.email);
    expect(res.body.tenant.status).toBe('TRIAL');
    expect(res.body.subscription.status).toBe('TRIAL');
    expect(res.body.subscription.usage.importExportLimit).toBe(2);
  });

  it('protects endpoints without a session', async () => {
    const res = await request(test.server).get('/v1/leads');
    expect(res.status).toBe(401);
  });
});

describe('Multi-tenant isolation (CRITICAL)', () => {
  const c1 = new Client(() => test.server);
  const c2 = new Client(() => test.server);
  let t1LeadId = '';
  let t2LeadId = '';

  beforeAll(async () => {
    await c1.login(T1.email, T1.password);
    await c2.register(T2); // second company registers fresh
  });

  it('each tenant creates its own lead', async () => {
    const r1 = await c1.postJson('/v1/leads', { fullName: 'عميل شركة الأولى', phone: '01011112222' });
    expect(r1.status).toBe(201);
    t1LeadId = r1.body.id;

    const r2 = await c2.postJson('/v1/leads', { fullName: 'عميل شركة الثانية', phone: '01011112222' });
    expect(r2.status).toBe(201);
    t2LeadId = r2.body.id;
    expect(t1LeadId).not.toBe(t2LeadId);
  });

  it('tenant A CANNOT read tenant B lead by id (404, not data)', async () => {
    const res = await c1.get(`/v1/leads/${t2LeadId}`);
    expect(res.status).toBe(404);
  });

  it('tenant A list never contains tenant B leads', async () => {
    const res = await c1.get('/v1/leads?pageSize=100');
    expect(res.status).toBe(200);
    const ids: string[] = res.body.items.map((l: { id: string }) => l.id);
    expect(ids).toContain(t1LeadId);
    expect(ids).not.toContain(t2LeadId);
    expect(res.body.items.every((l: { fullName: string }) => l.fullName === 'عميل شركة الأولى')).toBe(true);
  });

  it('tenant A CANNOT update tenant B lead', async () => {
    const res = await c1.patchJson(`/v1/leads/${t2LeadId}`, { fullName: 'اختراق' });
    expect([404, 403]).toContain(res.status);
  });

  it('tenant A CANNOT assign tenant B users to its lead', async () => {
    const t2user = await prisma.user.findFirstOrThrow({ where: { email: T2.email } });
    const res = await c1.postJson(`/v1/leads/${t1LeadId}/assign`, { userId: t2user.id });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('INVALID_ASSIGNEE');
  });

  it('duplicate phone detection within a tenant', async () => {
    const res = await c1.postJson('/v1/leads', { fullName: 'مكرر', phone: '01011112222' });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('DUPLICATE_LEAD');
    // …but the SAME phone in another tenant is fine (proven by t2 lead above)
  });
});

describe('RBAC / ABAC', () => {
  const admin = new Client(() => test.server);
  const manager = new Client(() => test.server);
  const sales = new Client(() => test.server);
  const salesPeer = new Client(() => test.server);
  let salesId = '';
  let peerId = '';

  beforeAll(async () => {
    await admin.login(T1.email, T1.password);
    // create manager + two sales employees under them
    const m = await admin.postJson('/v1/users', {
      email: 'manager@iso.test', fullName: 'مدير الفريق', phone: '01011110001',
      role: 'MANAGER', password: 'Passw0rdM1',
    });
    expect(m.status).toBe(201);
    const s1 = await admin.postJson('/v1/users', {
      email: 'sales@iso.test', fullName: 'مندوب أول', phone: '01011110002',
      role: 'SALES', managerId: m.body.id, password: 'Passw0rdS1',
    });
    const s2 = await admin.postJson('/v1/users', {
      email: 'salespeer@iso.test', fullName: 'مندوب ثانٍ', phone: '01011110003',
      role: 'SALES', managerId: m.body.id, password: 'Passw0rdS2',
    });
    salesId = s1.body.id;
    peerId = s2.body.id;
    await manager.login('manager@iso.test', 'Passw0rdM1');
    await sales.login('sales@iso.test', 'Passw0rdS1');
    await salesPeer.login('salespeer@iso.test', 'Passw0rdS2');
  });

  it('SALES receives a masked phone number (server-side)', async () => {
    // SALES cannot create leads (per the role matrix) — the admin assigns one
    const created = await admin.postJson('/v1/leads', { fullName: 'عميل المندوب', phone: '01012345678', assignedSalesId: salesId });
    expect(created.status).toBe(201);
    const leadId = created.body.id;
    const detail = await sales.get(`/v1/leads/${leadId}`);
    expect(detail.status).toBe(200);
    expect(detail.body.phone).toBe('010****678');
    expect(detail.body.phoneMasked).toBe(true);
    // ADMIN sees the raw number
    const adminView = await admin.get(`/v1/leads/${leadId}`);
    expect(adminView.body.phone).toBe('+201012345678');
    expect(adminView.body.phoneMasked).toBe(false);
  });

  it('SALES cannot export leads (permission denied)', async () => {
    const res = await sales.get('/v1/leads/export');
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('PERMISSION_DENIED');
    expect(res.body.details.missingPermissions).toContain('leads.export');
  });

  it('SALES cannot import leads', async () => {
    const res = await sales.upload('/v1/leads/import', 'file', {
      data: Buffer.from('name,phone\nx,01099998888\n'),
      filename: 'leads.csv',
      mime: 'text/csv',
    });
    expect(res.status).toBe(403);
  });

  it('SALES sees only their own leads (ABAC scope)', async () => {
    const mine = await sales.get('/v1/leads');
    const peers = await salesPeer.get('/v1/leads');
    expect(mine.body.items).toHaveLength(1);
    expect(mine.body.items[0].assignedSalesId).toBe(salesId);
    expect(peers.body.items).toHaveLength(0);
    // sales cannot open another sales person's lead
    const cross = await salesPeer.get(`/v1/leads/${mine.body.items[0].id}`);
    expect(cross.status).toBe(404);
  });

  it('MANAGER sees the whole team and cannot manage billing', async () => {
    // unassigned leads are outside the manager scope — only the admin assigns them
    const all = await admin.get('/v1/leads?pageSize=100');
    const someLead = all.body.items.find((l: { assignedSalesId: string | null }) => !l.assignedSalesId);
    expect(someLead).toBeDefined();
    const adminAssign = await admin.postJson(`/v1/leads/${someLead.id}/assign`, { userId: salesId });
    expect(adminAssign.status).toBe(200);

    // managers may reassign leads WITHIN their team
    const managerReassign = await manager.postJson(`/v1/leads/${someLead.id}/assign`, { userId: peerId });
    expect(managerReassign.status).toBe(200);

    // the manager sees every lead owned by their team — and only those
    const list = await manager.get('/v1/leads');
    expect(list.body.items.length).toBeGreaterThanOrEqual(2);
    for (const item of list.body.items as Array<{ assignedSalesId: string | null }>) {
      expect([salesId, peerId]).toContain(item.assignedSalesId);
    }
    const billing = await manager.get('/v1/billing/subscription');
    expect(billing.status).toBe(403);
  });

  it('blocks invalid lead status transitions', async () => {
    const created = await admin.postJson('/v1/leads', { fullName: 'عميل حالة', phone: '01055556666', assignedSalesId: salesId });
    expect(created.status).toBe(201);
    const id = created.body.id;
    const bad = await sales.postJson(`/v1/leads/${id}/status`, { status: 'CONTRACT' });
    expect(bad.status).toBe(400);
    expect(bad.body.code).toBe('INVALID_TRANSITION');
    const ok = await sales.postJson(`/v1/leads/${id}/status`, { status: 'CONTACTED' });
    expect(ok.status).toBe(200);
    expect(ok.body.status).toBe('CONTACTED');
  });
});

describe('Session security', () => {
  it('rotates refresh tokens and detects reuse (family revocation)', async () => {
    const c = new Client(() => test.server);
    const login1 = await c.login(T1.email, T1.password);
    expect(login1.status).toBe(200);
    const cookieHeader = (login1.headers['set-cookie'] as unknown as string[])
      .map((ck) => ck.split(';')[0])
      .join('; ');
    const refreshCookie = cookieHeader.split('; ').find((x) => x.startsWith('insent_rt='))!;

    // first refresh — rotates
    const r1 = await request(test.server)
      .post('/v1/auth/refresh')
      .set('Cookie', cookieHeader)
      .set('X-Insent-Client', 'web');
    expect(r1.status).toBe(200);
    const newCookie = (r1.headers['set-cookie'] as unknown as string[])
      .map((ck) => ck.split(';')[0])
      .join('; ');

    // REPLAY of the OLD refresh token → family revoked
    const replay = await request(test.server)
      .post('/v1/auth/refresh')
      .set('Cookie', [cookieHeader.split('; ')[0], refreshCookie].join('; '))
      .set('X-Insent-Client', 'web');
    expect(replay.status).toBe(401);
    expect(replay.body.code).toBe('REFRESH_REUSED');

    // the legitimately-rotated token is now dead too (family revoked)
    const r2 = await request(test.server)
      .post('/v1/auth/refresh')
      .set('Cookie', newCookie)
      .set('X-Insent-Client', 'web');
    expect(r2.status).toBe(401);
  });

  it('logout revokes the session', async () => {
    const c = new Client(() => test.server);
    await c.login(T1.email, T1.password);
    const out = await c.postJson('/v1/auth/logout');
    expect(out.status).toBe(200);
    const me = await c.get('/v1/auth/me');
    expect(me.status).toBe(401);
  });
});
