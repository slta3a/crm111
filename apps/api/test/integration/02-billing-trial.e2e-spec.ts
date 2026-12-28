/**
 * CRITICAL WORKFLOW TESTS — SaaS billing:
 *  - pricing preview & discount engine integration
 *  - trial import/export limit of TWO combined operations (server-enforced)
 *  - InstaPay manual payment flow (receipt upload ≠ activation)
 *  - owner approval → subscription activation → limits restored
 *  - package unit quotas & extra-user policy
 */
import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import { Client } from '../setup/client';
import { createTestApp, type TestClient } from '../setup/app-factory';
import { PrismaClient } from '@prisma/client';

let test: TestClient;
let prisma: PrismaClient;
let plan30Id = '';

const ACME = {
  companyName: 'Billing Co',
  fullName: 'Billing Admin',
  email: 'admin@billing.test',
  password: 'Passw0rdBilling',
};

beforeAll(async () => {
  test = await createTestApp();
  prisma = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL! } } });
  const plan = await prisma.plan.findUniqueOrThrow({ where: { code: 'USERS_30' } });
  plan30Id = plan.id;
});

afterAll(async () => {
  await prisma.$disconnect();
  await test.app.close();
});

describe('Pricing engine (via API)', () => {
  const c = new Client(() => test.server);

  beforeAll(async () => {
    await c.register(ACME);
  });

  it('exposes the three EGP plans publicly', async () => {
    const res = await c.get('/v1/billing/plans');
    expect(res.status).toBe(200);
    expect(res.body.items).toHaveLength(3);
    expect(res.body.items.find((p: { code: string }) => p.code === 'USERS_30').unitLimitLabel).toBe('غير محدود');
  });

  it('previews 12 months first-time discount transparently', async () => {
    const res = await c.postJson('/v1/billing/preview', { planId: plan30Id, months: 12, users: 30 });
    expect(res.status).toBe(200);
    expect(res.body.subtotalEgp).toBe(30000);
    expect(res.body.appliedDiscountPct).toBe(0.2);
    expect(res.body.discountEgp).toBe(6000);
    expect(res.body.totalEgp).toBe(24000);
    expect(res.body.firstTimeDiscountApplied).toBe(true);
  });

  it('never stacks duration + volume discounts (highest wins)', async () => {
    const res = await c.postJson('/v1/billing/preview', { planId: plan30Id, months: 12, users: 40 });
    expect(res.body.durationDiscountPct).toBe(0.2);
    expect(res.body.volumeDiscountPct).toBe(0.1);
    expect(res.body.appliedDiscountPct).toBe(0.2); // NOT 30%
  });

  it('bills extra users above 30 at 100 EGP/month', async () => {
    const res = await c.postJson('/v1/billing/preview', { planId: plan30Id, months: 1, users: 35 });
    expect(res.body.extraUsers).toBe(5);
    expect(res.body.subtotalEgp).toBe(3000);
    expect(res.body.volumeDiscountPct).toBe(0.1);
    expect(res.body.totalEgp).toBe(2700);
  });
});

describe('Trial import/export limit (2 combined operations)', () => {
  const c = new Client(() => test.server);

  beforeAll(async () => {
    await c.register({ ...ACME, email: 'trial@billing.test', companyName: 'Trial Co' });
  });

  it('allows import #1 and #2, blocks #3', async () => {
    const csv = (name: string) => ({
      data: Buffer.from(`name,phone\n${name},01055500${String(Math.floor(Math.random() * 900) + 100)}\n`),
      filename: 'leads.csv',
      mime: 'text/csv',
    });
    const first = await c.upload('/v1/leads/import', 'file', csv('أحمد تجربة'));
    expect(first.status).toBe(200);
    expect(first.body.created).toBe(1);

    const second = await c.upload('/v1/leads/import', 'file', csv('سارة تجربة'));
    expect(second.status).toBe(200);

    const third = await c.upload('/v1/leads/import', 'file', csv('محمود تجربة'));
    expect(third.status).toBe(402);
    expect(third.body.code).toBe('TRIAL_LIMIT_REACHED');
  });

  it('blocks export too — the limit counts imports AND exports combined', async () => {
    const res = await c.get('/v1/leads/export');
    expect(res.status).toBe(402);
    expect(res.body.code).toBe('TRIAL_LIMIT_REACHED');
  });

  it('preserves all imported records (nothing deleted)', async () => {
    const res = await c.get('/v1/leads');
    expect(res.body.total).toBeGreaterThanOrEqual(2);
  });

  it('shows the usage in /auth/me', async () => {
    const me = await c.get('/v1/auth/me');
    expect(me.body.subscription.usage.importExportUsed).toBe(2);
    expect(me.body.subscription.usage.importExportLimit).toBe(2);
  });
});

describe('InstaPay manual payment flow', () => {
  const c = new Client(() => test.server);
  let paymentId = '';

  beforeAll(async () => {
    await c.register({ ...ACME, email: 'pay@billing.test', companyName: 'Pay Co' });
  });

  it('creates a pending payment with a transparent breakdown', async () => {
    const res = await c.postJson('/v1/billing/payments', {
      planId: plan30Id, months: 6, referenceNumber: 'IP-TEST-001',
    });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('PENDING');
    expect(Number(res.body.amountEgp)).toBe(12600); // (2500*6) − 16%
    paymentId = res.body.id;
  });

  it('accepts a receipt upload — but does NOT activate anything', async () => {
    const res = await c.upload(`/v1/billing/payments/${paymentId}/receipt`, 'file', {
      data: Buffer.from('%PDF-1.4 fake receipt for test'),
      filename: 'receipt.pdf',
      mime: 'application/pdf',
    });
    expect(res.status).toBe(200);
    const sub = await c.get('/v1/billing/subscription');
    expect(sub.body.status).toBe('TRIAL'); // still trial!
  });

  it('rejects invalid receipt types', async () => {
    const res = await c.upload(`/v1/billing/payments/${paymentId}/receipt`, 'file', {
      data: Buffer.from('MZ\x90\x00 malicious'),
      filename: 'receipt.exe',
      mime: 'application/octet-stream',
    });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('INVALID_FILE_TYPE');
  });

  it('the payment stays pending — activation requires the owner console', async () => {
    const payments = await c.get('/v1/billing/payments');
    expect(payments.body.items[0].status).toBe('PENDING');
    expect(payments.body.items[0].receipt).not.toBeNull();
  });
});

describe('Owner approval → subscription activation (simulated via DB)', () => {
  const c = new Client(() => test.server);

  beforeAll(async () => {
    await c.register({ ...ACME, email: 'approve@billing.test', companyName: 'Approve Co' });
  });

  it('restores unlimited import/export after paid activation', async () => {
    // The owner console (separate app) performs this operation — here we
    // simulate its effect exactly as OwnerApi would write it:
    const tenant = await prisma.tenant.findFirstOrThrow({
      where: { name: 'Approve Co' },
      include: { subscription: true },
    });
    await prisma.payment.create({
      data: {
        tenantId: tenant.id, planId: plan30Id, durationMonths: 12,
        amountEgp: 24000, status: 'APPROVED',
      },
    });
    await prisma.subscription.update({
      where: { tenantId: tenant.id },
      data: {
        status: 'ACTIVE', durationMonths: 12, pricePaidEgp: 24000,
        discountAppliedPct: 0.2, firstTimeDiscountApplied: true,
        startedAt: new Date(), expiresAt: new Date(Date.now() + 365 * 86400000),
      },
    });
    await prisma.tenant.update({
      where: { id: tenant.id },
      data: { status: 'ACTIVE', firstTimeDiscountUsed: true },
    });

    // import/export now unlimited even though 2 ops were never used
    const me = await c.get('/v1/auth/me');
    expect(me.body.subscription.status).toBe('ACTIVE');
    expect(me.body.subscription.usage.importExportLimit).toBeNull();
    const res = await c.get('/v1/leads/export');
    expect(res.status).toBe(200);
    expect(res.text).toContain('fullName');
  });

  it('first-time discount flag is consumed after activation (enforced server-side)', async () => {
    const res = await c.postJson('/v1/billing/preview', { planId: plan30Id, months: 6, users: 30 });
    expect(res.body.durationDiscountPct).toBe(0); // no longer first purchase
    expect(res.body.totalEgp).toBe(15000);
  });
});

describe('Package quotas', () => {
  const c = new Client(() => test.server);

  beforeAll(async () => {
    await c.register({ ...ACME, email: 'quota@billing.test', companyName: 'Quota Co' });
  });

  it('enforces the plan user limit (5 users plan)', async () => {
    const plan5 = await prisma.plan.findUniqueOrThrow({ where: { code: 'USERS_5' } });
    // switch the tenant to the 5-user plan directly (as owner console would)
    const tenant = await prisma.tenant.findFirstOrThrow({
      where: { name: 'Quota Co' },
      include: { subscription: true },
    });
    await prisma.subscription.update({
      where: { tenantId: tenant.id },
      data: { planId: plan5.id },
    });

    // admin + 4 more = 5 → the 6th must fail
    for (let i = 1; i <= 4; i++) {
      const res = await c.postJson('/v1/users', {
        email: `u${i}@quota.test`, fullName: `مستخدم ${i}`, phone: `0102220000${i}`,
        role: 'SALES', password: 'Passw0rdQuota',
      });
      expect(res.status).toBe(201);
    }
    const sixth = await c.postJson('/v1/users', {
      email: 'u5@quota.test', fullName: 'مستخدم زائد', phone: '01022200005',
      role: 'SALES', password: 'Passw0rdQuota',
    });
    expect(sixth.status).toBe(403);
    expect(sixth.body.code).toBe('USER_LIMIT_REACHED');
  });

  it('enforces the unit quota for the 5-user/300-unit plan', async () => {
    const tenant = await prisma.tenant.findFirstOrThrow({ where: { name: 'Quota Co' } });
    const project = await prisma.project.create({
      data: { tenantId: tenant.id, name: 'مشروع الكوتة' },
    });
    // bulk-create 300 units directly inside a tenant-scoped transaction
    // (RLS applies to direct prisma access too), then unit #301 must be
    // rejected by the API
    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenant.id}, true)`;
      await tx.unit.createMany({
        data: Array.from({ length: 300 }, (_, i) => ({
          tenantId: tenant.id, projectId: project.id, code: `Q-${i + 1}`,
          type: 'APARTMENT' as const, priceEgp: 100000, status: 'AVAILABLE' as const,
        })),
      });
    });
    const res = await c.postJson('/v1/units', {
      projectId: project.id, code: 'Q-301', type: 'APARTMENT', priceEgp: 100000,
    });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('UNIT_QUOTA_EXCEEDED');
    // usage reflects the quota
    const usage = await c.get('/v1/units/usage');
    expect(usage.body.used).toBe(300);
    expect(usage.body.limit).toBe(300);
    expect(usage.body.unlimited).toBe(false);
  });
});
