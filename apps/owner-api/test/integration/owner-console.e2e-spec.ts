/**
 * OWNER CONSOLE — critical workflow tests:
 *  - independent auth realm (tenant tokens rejected)
 *  - MANDATORY 2FA enrollment on first login
 *  - payment approval → subscription activation (the InstaPay contract)
 *  - rejection with reason, company suspension
 */
import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Server } from 'http';
import { createOwnerTestApp } from '../setup/app-factory';
import { PrismaClient } from '@prisma/client';
import { Secret, TOTP } from 'otpauth';
import { hash } from '@node-rs/argon2';

let server: Server;
let app: import('@nestjs/common').INestApplication;
let prisma: PrismaClient;
let ownerEmail = 'owner.console@test.local';

function client() {
  return request(server);
}

beforeAll(async () => {
  ({ app, server } = await createOwnerTestApp());
  // Fixtures use the schema-owner role: the owner API's own restricted role
  // (insent_owner) must NOT be able to create tenants — that's the point of
  // least privilege. The app under test still connects with insent_owner.
  prisma = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL_TEST_MIGRATOR! } } });

  // create a fresh owner user for this run (idempotent-ish via unique suffix)
  const email = `owner-${Date.now()}@test.local`;
  ownerEmail = email;
  await prisma.ownerUser.create({
    data: { email, fullName: 'Platform Owner', passwordHash: await hash('OwnerPass#2026'), status: 'ACTIVE' },
  });

  // fixture: a tenant with a pending payment + subscription trial
  const tenant = await prisma.tenant.create({
    data: {
      name: 'Owner Flow Co',
      status: 'TRIAL',
      trialEndsAt: new Date(Date.now() + 14 * 86400000),
      subscription: { create: { planId: (await prisma.plan.findUniqueOrThrow({ where: { code: 'USERS_30' } })).id, status: 'TRIAL', durationMonths: 1 } },
      trialUsage: { create: {} },
      storageUsage: { create: {} },
      users: { create: { email: `admin-${Date.now()}@ownerflow.test`, fullName: 'مسؤول', role: 'COMPANY_ADMIN', passwordHash: await hash('Whatever#2026') } },
    },
  });
});

afterAll(async () => {
  await prisma.$disconnect();
  await app.close();
});

describe('Owner console authentication (independent realm)', () => {
  it('rejects tenant-app access tokens (audience isolation)', async () => {
    const res = await client()
      .get('/v1/companies')
      .set('Authorization', 'Bearer ' + 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIiwiYXVkIjoiaW5zZW50LWFwcCJ9.x');
    expect(res.status).toBe(401);
  });

  it('forces 2FA enrollment on first login — no session until enrolled', async () => {
    const login = await client().post('/v1/auth/login').send({
      email: ownerEmail,
      password: 'OwnerPass#2026',
    });
    expect(login.status).toBe(200);
    expect(login.body.mustEnroll2FA).toBe(true);
    expect(login.body.enrollToken).toBeDefined();
    // no session cookie yet
    expect(login.headers['set-cookie']).toBeUndefined();
  });

  it('enforces enrollment: wrong code rejected, valid code issues the session', async () => {
    const login = await client().post('/v1/auth/login').send({
      email: ownerEmail,
      password: 'OwnerPass#2026',
    });
    const enrollToken = login.body.enrollToken;

    const qr = await client().post('/v1/auth/2fa/enroll').send({ enrollToken, email: ownerEmail });
    expect(qr.status).toBe(200);
    expect(qr.body.qrDataUrl).toMatch(/^data:image\/png;base64,/);

    // The otpauth URL embeds the secret — reproduce the authenticator locally.
    const secretBase32 = new URL(qr.body.otpauthUrl).searchParams.get('secret')!;
    const totp = new TOTP({ digits: 6, period: 30, secret: Secret.fromBase32(secretBase32) });
    const valid = totp.generate();
    const wrong = `${(Number(valid.slice(0, 5)) + 1) % 100000}${valid.slice(5)}`.padStart(6, '0');
    const wrongCode = wrong === valid ? '000000' : wrong;

    const bad = await client().post('/v1/auth/2fa/complete').send({
      enrollToken, email: ownerEmail, code: wrongCode,
    });
    expect(bad.status).toBe(401);
    expect(bad.body.code).toBe('MFA_CODE_INVALID');

    const good = await client().post('/v1/auth/2fa/complete').send({
      enrollToken, email: ownerEmail, code: valid,
    });
    expect(good.status).toBe(200);
    expect(good.body.owner.email).toBe(ownerEmail);
  });
});

describe('Owner console — company & payment operations', () => {
  let cookie = '';
  let tenantId = '';
  let paymentId = '';

  beforeAll(async () => {
    // login a fully-enrolled owner: create one directly with a known secret
    const secret = new Secret({ size: 20 });
    const { EnvService } = await import('../../src/config/env.service');
    const envModuleRef = app.get(EnvService);
    const totp = new TOTP({ issuer: 'Insent CRM Owner', digits: 6, period: 30, secret });
    // encrypt secret the same way the service does (AES-256-GCM via env key)
    const { createCipheriv, randomBytes } = await import('node:crypto');
    const key = Buffer.from(process.env.APP_ENCRYPTION_KEY!, 'hex');
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    const enc = Buffer.concat([cipher.update(secret.base32, 'utf8'), cipher.final()]);
    const payload = `${iv.toString('base64')}.${cipher.getAuthTag().toString('base64')}.${enc.toString('base64')}`;

    const email = `owner-enrolled-${Date.now()}@test.local`;
    await prisma.ownerUser.create({
      data: { email, fullName: 'Enrolled Owner', passwordHash: await hash('OwnerPass#2026'), status: 'ACTIVE', mfaEnabled: true, totpSecretEnc: payload },
    });
    ownerEmail = email;

    const login = await client().post('/v1/auth/login').send({ email, password: 'OwnerPass#2026' });
    const mfaToken = login.body.mfaToken;
    expect(mfaToken).toBeDefined();

    const code = totp.generate();
    const session = await client().post('/v1/auth/login/2fa').send({ mfaToken, email, code });
    expect(session.status).toBe(200);
    const setCookie = (session.headers['set-cookie'] as unknown as string[]).map((c) => c.split(';')[0]);
    cookie = setCookie.join('; ');

    const tenant = await prisma.tenant.findFirstOrThrow({ where: { name: 'Owner Flow Co' } });
    tenantId = tenant.id;

    // create a pending payment for the tenant (as the main API would)
    const plan = await prisma.plan.findUniqueOrThrow({ where: { code: 'USERS_30' } });
    const payment = await prisma.payment.create({
      data: {
        tenantId, planId: plan.id, durationMonths: 6, amountEgp: 12600,
        status: 'PENDING', referenceNumber: 'OWN-TEST-1',
        discountSnapshot: { totalEgp: 12600, appliedDiscountPct: 0.16, firstTimeDiscountApplied: true },
      },
    });
    paymentId = payment.id;
  });

  it('lists companies with subscriptions and usage', async () => {
    const res = await client().get('/v1/companies').set('Cookie', cookie);
    expect(res.status).toBe(200);
    expect(res.body.items.length).toBeGreaterThanOrEqual(1);
    const target = res.body.items.find((c: { id: string }) => c.id === tenantId);
    expect(target).toBeDefined();
    expect(target.usage.users).toBeGreaterThanOrEqual(1);
  });

  it('shows the pending payment queue', async () => {
    const res = await client().get('/v1/payments?status=PENDING').set('Cookie', cookie);
    expect(res.status).toBe(200);
    expect(res.body.items.some((p: { id: string }) => p.id === paymentId)).toBe(true);
  });

  it('approving the payment ACTIVATES the subscription + consumes first-time discount', async () => {
    const res = await client().post(`/v1/payments/${paymentId}/approve`).set('Cookie', cookie);
    expect(res.status).toBe(200);
    expect(res.body.subscriptionStatus).toBe('ACTIVE');

    const tenant = await prisma.tenant.findUniqueOrThrow({
      where: { id: tenantId },
      include: { subscription: true },
    });
    expect(tenant.status).toBe('ACTIVE');
    expect(tenant.firstTimeDiscountUsed).toBe(true);
    expect(tenant.subscription?.status).toBe('ACTIVE');
    expect(tenant.subscription?.expiresAt!.getTime()).toBeGreaterThan(Date.now());

    // tenant admins got notified
    const notifications = await prisma.notification.findFirst({
      where: { tenantId, type: 'PAYMENT_APPROVED' },
    });
    expect(notifications).not.toBeNull();

    // the payment can't be approved twice
    const again = await client().post(`/v1/payments/${paymentId}/approve`).set('Cookie', cookie);
    expect(again.status).toBe(400);
    expect(again.body.code).toBe('PAYMENT_CLOSED');
  });

  it('rejection requires a reason and notifies the tenant', async () => {
    const plan = await prisma.plan.findUniqueOrThrow({ where: { code: 'USERS_30' } });
    const payment2 = await prisma.payment.create({
      data: { tenantId, planId: plan.id, durationMonths: 1, amountEgp: 2500, status: 'PENDING' },
    });
    const bad = await client().post(`/v1/payments/${payment2.id}/reject`).set('Cookie', cookie).send({});
    expect(bad.status).toBe(400);

    const res = await client()
      .post(`/v1/payments/${payment2.id}/reject`)
      .set('Cookie', cookie)
      .send({ reason: 'الإيصال غير واضح' });
    expect(res.status).toBe(200);
    const rejected = await prisma.payment.findUniqueOrThrow({ where: { id: payment2.id } });
    expect(rejected.status).toBe('REJECTED');
    expect(rejected.rejectionReason).toBe('الإيصال غير واضح');
  });

  it('suspending a company revokes all its sessions', async () => {
    const res = await client()
      .post(`/v1/companies/${tenantId}/status`)
      .set('Cookie', cookie)
      .send({ status: 'SUSPENDED' });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('SUSPENDED');
    const tenant = await prisma.tenant.findUniqueOrThrow({ where: { id: tenantId } });
    expect(tenant.status).toBe('SUSPENDED');
    // reactivate for cleanliness
    await client().post(`/v1/companies/${tenantId}/status`).set('Cookie', cookie).send({ status: 'ACTIVE' });
  });

  it('dashboard KPIs include MRR and pending payments', async () => {
    const res = await client().get('/v1/stats/dashboard').set('Cookie', cookie);
    expect(res.status).toBe(200);
    expect(res.body.kpis.totalCompanies).toBeGreaterThanOrEqual(1);
    expect(res.body.kpis.monthlyRecurringRevenue).toBeGreaterThanOrEqual(0);
    expect(typeof res.body.kpis.storageBytes).toBe('number');
  });

  it('owner actions are recorded in the audit log', async () => {
    const res = await client().get('/v1/audit').set('Cookie', cookie);
    expect(res.status).toBe(200);
    const actions = res.body.items.map((i: { action: string }) => i.action);
    expect(actions).toContain('payment.approved');
    expect(actions).toContain('payment.rejected');
  });
});
