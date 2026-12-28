/* =============================================================================
 * INSENT CRM — Development seed (NEVER run in production)
 *
 * Creates the subscription plans, a platform owner account and one demo
 * tenant ("Sakan Developments") with a full team, inventory, leads, tasks,
 * deals, goals and automation rules so the dashboards have meaningful data.
 *
 * Guarded: refuses to run when NODE_ENV === 'production'.
 * ========================================================================== */

import { PrismaClient, LeadStatus, Priority, UnitType, UnitStatus, DealStage, TaskType, GoalMetric, GoalPeriod, AutomationTrigger, DistributionStrategy, LeadSourceType } from '@prisma/client';
import { hash } from '@node-rs/argon2';

const prisma = new PrismaClient();

/** Minimal inline normalizer — the canonical one lives in @insent/shared. */
function normalizePhone(input: string): string {
  const digits = input.replace(/[^0-9]/g, '');
  let rest = digits;
  if (rest.startsWith('00')) rest = rest.slice(2);
  if (rest.startsWith('20')) rest = rest.slice(2);
  if (rest.length === 10 && rest.startsWith('1')) rest = `0${rest}`;
  if (rest.length === 11 && rest.startsWith('01')) return `+20${rest}`;
  if (rest.length === 10 && /^1[0125]/.test(rest)) return `+20${rest}`;
  return `+20${rest}`;
}

async function main() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to seed demo data in production.');
  }
  console.log('Seeding development data…');

  // ------------------------------------------------------------------ plans
  const plans = [
    { code: 'USERS_5', nameAr: 'باقة ٥ مستخدمين', nameEn: '5 Users Plan', monthlyPriceEgp: 500, userLimit: 5, unitLimit: 300, allowExtraUsers: false, sortOrder: 1 },
    { code: 'USERS_12', nameAr: 'باقة ١٢ مستخدماً', nameEn: '12 Users Plan', monthlyPriceEgp: 1000, userLimit: 12, unitLimit: 1500, allowExtraUsers: false, sortOrder: 2 },
    { code: 'USERS_30', nameAr: 'باقة ٣٠ مستخدماً', nameEn: '30 Users Plan', monthlyPriceEgp: 2500, userLimit: 30, unitLimit: -1, allowExtraUsers: true, sortOrder: 3 },
  ];
  for (const p of plans) {
    await prisma.plan.upsert({ where: { code: p.code }, update: p, create: p });
  }
  const plan30 = await prisma.plan.findUniqueOrThrow({ where: { code: 'USERS_30' } });

  // ------------------------------------------------------------- owner user
  const ownerEmail = 'owner@insent.test';
  const existingOwner = await prisma.ownerUser.findUnique({ where: { email: ownerEmail } });
  if (!existingOwner) {
    await prisma.ownerUser.create({
      data: {
        email: ownerEmail,
        fullName: 'Platform Owner',
        passwordHash: await hash('OwnerDev#2026'),
        status: 'ACTIVE',
      },
    });
    console.log('  owner user: owner@insent.test / OwnerDev#2026 (enrol 2FA on first login)');
  }

  // ------------------------------------------------------------- demo tenant
  const demoName = 'Sakan Developments';
  const existing = await prisma.tenant.findFirst({ where: { name: demoName } });
  if (existing) {
    console.log(`Demo tenant "${demoName}" already exists — nothing to do.`);
    return;
  }

  const tenant = await prisma.tenant.create({
    data: {
      name: demoName,
      status: 'TRIAL',
      locale: 'ar',
      trialEndsAt: new Date(Date.now() + 14 * 24 * 3600 * 1000),
    },
  });
  await prisma.subscription.create({
    data: { tenantId: tenant.id, planId: plan30.id, status: 'TRIAL', durationMonths: 1 },
  });
  await prisma.trialUsage.create({ data: { tenantId: tenant.id, importExportCount: 0 } });
  await prisma.storageUsage.create({ data: { tenantId: tenant.id, bytesUsed: 0, filesCount: 0 } });

  // ------------------------------------------------------------------ users
  const pwd = await hash('Dev#2026pass');
  const admin = await prisma.user.create({
    data: { tenantId: tenant.id, email: 'admin@sakan.test', fullName: 'أحمد سمير', role: 'COMPANY_ADMIN', passwordHash: pwd, phone: '+201000000001' },
  });
  const m1 = await prisma.user.create({
    data: { tenantId: tenant.id, email: 'mona@sakan.test', fullName: 'منى عبد الرحمن', role: 'MANAGER', passwordHash: pwd, phone: '+201000000002' },
  });
  const m2 = await prisma.user.create({
    data: { tenantId: tenant.id, email: 'kareem@sakan.test', fullName: 'كريم فؤاد', role: 'MANAGER', passwordHash: pwd, phone: '+201000000003' },
  });
  const sales = [] as { id: string }[];
  for (const [i, nm] of ['ياسمين علي', 'محمود شعبان', 'نورهان حسن', 'طارق زيدان'].entries()) {
    const s = await prisma.user.create({
      data: {
        tenantId: tenant.id,
        email: `sales${i + 1}@sakan.test`,
        fullName: nm,
        role: 'SALES',
        passwordHash: pwd,
        phone: `+20100000001${i}`,
        managerId: i < 2 ? m1.id : m2.id,
      },
    });
    sales.push({ id: s.id });
  }

  // ---------------------------------------------------------------- sources
  const sourceDefs = [
    { key: 'facebook', nameAr: 'فيسبوك', nameEn: 'Facebook', type: 'FACEBOOK' },
    { key: 'instagram', nameAr: 'إنستغرام', nameEn: 'Instagram', type: 'INSTAGRAM' },
    { key: 'meta_ads', nameAr: 'إعلانات ميتا', nameEn: 'Meta Ads', type: 'META_ADS' },
    { key: 'tiktok', nameAr: 'تيك توك', nameEn: 'TikTok', type: 'TIKTOK' },
    { key: 'whatsapp', nameAr: 'واتساب', nameEn: 'WhatsApp', type: 'WHATSAPP' },
    { key: 'website', nameAr: 'الموقع الإلكتروني', nameEn: 'Website', type: 'WEBSITE' },
    { key: 'manual', nameAr: 'إدخال يدوي', nameEn: 'Manual entry', type: 'MANUAL' },
    { key: 'other', nameAr: 'أخرى', nameEn: 'Other', type: 'OTHER' },
  ];
  const sources: Record<string, { id: string }> = {};
  for (const s of sourceDefs) {
    const row = await prisma.leadSource.create({ data: { tenantId: tenant.id, ...s } });
    sources[s.key] = row;
  }

  // ---------------------------------------------------------------- projects
  const zSouth = await prisma.project.create({
    data: {
      tenantId: tenant.id, name: 'زهرة ساوث — التجمع الخامس', developer: 'سكتن للتطوير',
      location: 'التجمع الخامس، القاهرة الجديدة', deliveryDate: new Date('2027-06-30'),
      description: 'مجمع سكني متكامل بشقق وأبنية تاون هاوس مع مساحات خضراء.',
      paymentPlans: [{ label: '10% مقدم وتقسيط 8 سنوات', downPaymentPct: 10, installmentYears: 8 }],
    },
  });
  const northCoast = await prisma.project.create({
    data: {
      tenantId: tenant.id, name: 'شمال سكتن — الساحل الشمالي', developer: 'سكتن للتطوير',
      location: 'سيدي عبد الرحمن، الساحل الشمالي', deliveryDate: new Date('2028-01-15'),
      description: 'شاليهات إطلالة بحرية مباشرة مع خدمات فندقية.',
    },
  });
  const downtown = await prisma.project.create({
    data: {
      tenantId: tenant.id, name: 'سكتن داون تاون — العاصمة الإدارية', developer: 'سكتن للتطوير',
      location: 'العاصمة الإدارية الجديدة', deliveryDate: new Date('2027-12-01'),
      description: 'وحدات إدارية وتجارية بمساحات مرنة.',
    },
  });

  // ------------------------------------------------------------------- units
  const unitDefs: Array<[typeof zSouth, string, UnitType, number, number, number, UnitStatus]> = [
    [zSouth, 'A-101', 'APARTMENT', 135, 3, 4200000, 'AVAILABLE'],
    [zSouth, 'A-102', 'APARTMENT', 140, 3, 4350000, 'RESERVED'],
    [zSouth, 'A-201', 'APARTMENT', 150, 3, 4700000, 'AVAILABLE'],
    [zSouth, 'B-105', 'DUPLEX', 220, 4, 7300000, 'AVAILABLE'],
    [zSouth, 'T-03', 'TOWNHOUSE', 245, 4, 8100000, 'SOLD'],
    [zSouth, 'T-07', 'TOWNHOUSE', 245, 4, 8150000, 'AVAILABLE'],
    [northCoast, 'C-12', 'CHALET', 95, 2, 3600000, 'AVAILABLE'],
    [northCoast, 'C-15', 'CHALET', 100, 2, 3750000, 'RESERVED'],
    [northCoast, 'V-22', 'VILLA', 300, 5, 14500000, 'AVAILABLE'],
    [downtown, 'O-301', 'ADMINISTRATIVE', 80, 1, 2800000, 'AVAILABLE'],
    [downtown, 'O-305', 'ADMINISTRATIVE', 85, 1, 2950000, 'AVAILABLE'],
    [downtown, 'R-08', 'COMMERCIAL', 120, 1, 6400000, 'HELD'],
  ];
  for (const [project, code, type, area, bed, price, status] of unitDefs) {
    await prisma.unit.create({
      data: {
        tenantId: tenant.id, projectId: project.id, code, building: code.split('-')[0],
        floor: code.split('-')[1], type, areaSqm: area, bedrooms: bed, bathrooms: Math.max(1, bed! - 1),
        priceEgp: price, downPaymentEgp: Math.round(price * 0.1), status,
        installmentPlan: { downPaymentPct: 10, installmentYears: 8 },
      },
    });
  }

  // ------------------------------------------------------------------- leads
  const firstNames = ['محمد', 'فاطمة', 'أحمد', 'سارة', 'مصطفى', 'هدى', 'خالد', 'أمنية', 'عمرو', 'دعاء', 'حسن', 'مريم', 'يوسف', 'نادين', 'إسلام', 'رنا', 'عادل', 'سلمى', 'طارق', 'منى', 'وليد', 'إيمان', 'شريف', 'بسمة', 'كريم', 'هبة', 'زياد', 'ندى', 'سيف', 'لينا'];
  const lastNames = ['الشريف', 'عبد الله', 'منصور', 'الجندي', 'سليمان', 'فتحي', 'الديب', 'رمضان', 'شاكر', 'عوض'];
  const statuses: LeadStatus[] = ['NEW', 'NEW', 'CONTACTED', 'CONTACTED', 'QUALIFIED', 'QUALIFIED', 'FOLLOW_UP', 'FOLLOW_UP', 'FOLLOW_UP', 'SITE_VISIT', 'SITE_VISIT', 'BOOKING', 'BOOKING', 'CONTRACT', 'REJECTED', 'UNQUALIFIED'];
  const sourceKeys = ['facebook', 'instagram', 'meta_ads', 'tiktok', 'whatsapp', 'website', 'manual', 'other'];
  const projects = [zSouth, northCoast, downtown];
  const priorities: Priority[] = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];
  const now = Date.now();

  for (let i = 0; i < 30; i++) {
    const status = statuses[i % statuses.length];
    const sourceKey = sourceKeys[i % sourceKeys.length];
    const project = projects[i % projects.length];
    const assigned = i % 3 === 0 ? null : sales[i % sales.length];
    const manager = assigned ? (i % 2 === 0 ? m1 : m2) : null;
    const createdAt = new Date(now - (i * 36 + 12) * 3600 * 1000);
    const contacted = status !== 'NEW' ? new Date(createdAt.getTime() + 25 * 60 * 1000) : null;
    const followUp = ['FOLLOW_UP', 'SITE_VISIT', 'BOOKING'].includes(status)
      ? new Date(now + (i % 5) * 24 * 3600 * 1000)
      : null;
    const lead = await prisma.lead.create({
      data: {
        tenantId: tenant.id,
        fullName: `${firstNames[i % firstNames.length]} ${lastNames[i % lastNames.length]}`,
        rawPhone: `+2010${String(120000000 + i * 37).slice(0, 8)}`,
        normalizedPhone: normalizePhone(`+2010${String(120000000 + i * 37).slice(0, 8)}`),
        email: i % 2 === 0 ? `customer${i}@example.com` : null,
        budgetEgp: [2500000, 4000000, 6500000, 9000000][i % 4],
        preferredLocation: ['التجمع الخامس', 'الساحل الشمالي', 'العاصمة الإدارية', 'الشيخ زايد'][i % 4],
        preferredUnitType: (['APARTMENT', 'VILLA', 'CHALET', 'TOWNHOUSE'] as UnitType[])[i % 4],
        projectId: project.id,
        sourceId: sources[sourceKey].id,
        assignedSalesId: assigned?.id ?? null,
        assignedManagerId: manager?.id,
        status,
        priority: priorities[i % priorities.length],
        lostReason: status === 'REJECTED' ? 'السعر أعلى من الميزانية' : status === 'UNQUALIFIED' ? 'غير جاد في الشراء' : null,
        lastContactedAt: contacted,
        firstResponseAt: contacted,
        nextFollowUpAt: followUp,
        createdById: admin.id,
        createdAt,
        updatedAt: createdAt,
      },
    });
    await prisma.leadActivity.create({
      data: { tenantId: tenant.id, leadId: lead.id, userId: admin.id, type: 'CREATED', after: { status }, createdAt },
    });
    if (assigned) {
      await prisma.leadAssignment.create({
        data: { tenantId: tenant.id, leadId: lead.id, toUserId: assigned.id, assignedByUserId: admin.id, reason: 'توزيع مبدئي', createdAt },
      });
    }
    if (i % 4 === 1) {
      await prisma.leadNote.create({
        data: { tenantId: tenant.id, leadId: lead.id, userId: assigned?.id ?? admin.id, body: 'العميل مهتم بمعرفة تفاصيل التقسيط ومقدم الحجز.', createdAt: new Date(createdAt.getTime() + 3600 * 1000) },
      });
    }
  }

  // ------------------------------------------------------------------- tasks
  const leadSample = await prisma.lead.findMany({ where: { tenantId: tenant.id }, take: 8, orderBy: { createdAt: 'asc' } });
  for (const [i, lead] of leadSample.entries()) {
    await prisma.task.create({
      data: {
        tenantId: tenant.id, leadId: lead.id, assigneeId: sales[i % sales.length].id, createdById: admin.id,
        title: i % 2 === 0 ? 'مكالمة متابعة مع العميل' : 'تحديد موعد زيارة الموقع',
        type: i % 2 === 0 ? TaskType.FOLLOW_UP_CALL : TaskType.SITE_VISIT,
        priority: (['HIGH', 'MEDIUM'] as Priority[])[i % 2],
        dueAt: new Date(now + (i % 5 - 1) * 24 * 3600 * 1000),
      },
    });
  }

  // ------------------------------------------------------------------- deals
  const qualifiedLeads = await prisma.lead.findMany({ where: { tenantId: tenant.id, status: { in: ['BOOKING', 'CONTRACT', 'SITE_VISIT'] } }, take: 5 });
  const dealStages: DealStage[] = ['NEGOTIATION', 'BOOKING', 'CONTRACT', 'WON', 'LOST'];
  for (const [i, lead] of qualifiedLeads.entries()) {
    await prisma.deal.create({
      data: {
        tenantId: tenant.id, title: `صفقة ${lead.fullName}`,
        leadId: lead.id, projectId: lead.projectId,
        valueEgp: [4200000, 3600000, 8100000, 4700000, 2800000][i % 5],
        stage: dealStages[i % dealStages.length],
        probability: [40, 60, 80, 100, 0][i % 5],
        salesUserId: lead.assignedSalesId ?? admin.id,
        expectedCloseAt: new Date(now + (i + 1) * 14 * 24 * 3600 * 1000),
      },
    });
  }

  // --------------------------------------------------------- goals & settings
  await prisma.goal.createMany({
    data: [
      { tenantId: tenant.id, metric: GoalMetric.CALLS, period: GoalPeriod.DAILY, target: 20, startDate: new Date(), createdById: admin.id },
      { tenantId: tenant.id, metric: GoalMetric.SITE_VISITS, period: GoalPeriod.WEEKLY, target: 6, startDate: new Date(), createdById: admin.id },
      { tenantId: tenant.id, metric: GoalMetric.BOOKINGS, period: GoalPeriod.MONTHLY, target: 4, startDate: new Date(), createdById: admin.id },
      { tenantId: tenant.id, metric: GoalMetric.CALLS, period: GoalPeriod.DAILY, target: 6, startDate: new Date(), userId: sales[0].id, createdById: admin.id },
    ],
  });

  await prisma.automationRule.createMany({
    data: [
      {
        tenantId: tenant.id, name: 'إسناد العملاء الجدد تلقائياً', trigger: AutomationTrigger.LEAD_CREATED,
        conditions: [], actions: [{ type: 'AUTO_ASSIGN', config: {} }], createdById: admin.id,
      },
      {
        tenantId: tenant.id, name: 'تنبيه المدير عند التأخر في التواصل', trigger: AutomationTrigger.SLA_BREACH,
        conditions: [], actions: [{ type: 'NOTIFY_ROLE', config: { role: 'MANAGER' } }], createdById: admin.id,
      },
    ],
  });

  const distConfig = await prisma.distributionConfig.create({
    data: { tenantId: tenant.id, isEnabled: false, strategy: DistributionStrategy.ROUND_ROBIN, slaHours: 24 },
  });
  for (const s of sales) {
    await prisma.distributionQuota.create({
      data: { configId: distConfig.id, userId: s.id, dailyQuota: 10, weight: 1 },
    });
  }

  console.log(`Seeded demo tenant "${demoName}" (${tenant.id}).`);
  console.log('  admin@sakan.test / Dev#2026pass  (Company Admin)');
  console.log('  mona@sakan.test  / Dev#2026pass  (Manager)');
  console.log('  sales1@sakan.test / Dev#2026pass (Sales)');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
