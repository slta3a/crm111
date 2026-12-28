import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { calcSubscriptionPrice, type PricingBreakdown } from '@insent/shared';
import { PrismaService } from '../../common/prisma/prisma.module';
import { AuditService } from '../../common/audit/audit.service';
import { NotificationService } from '../../common/notifications/notification.service';
import { EmailService } from '../../common/email/email.service';
import { StorageService } from '../../common/storage/storage.service';
import { EnvService } from '../../config/env.service';
import type { AuthUser } from '../../common/decorators/auth.decorators';

@Injectable()
export class BillingService {
  private readonly logger = new Logger(BillingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationService,
    private readonly email: EmailService,
    private readonly storage: StorageService,
    private readonly env: EnvService,
  ) {}

  // ------------------------------------------------------------------- plans

  async plans() {
    const plans = await this.prisma.plan.findMany({
      where: { isActive: true },
      orderBy: { sortOrder: 'asc' },
    });
    return {
      items: plans.map((p) => ({
        id: p.id,
        code: p.code,
        nameAr: p.nameAr,
        nameEn: p.nameEn,
        monthlyPriceEgp: p.monthlyPriceEgp,
        userLimit: p.userLimit,
        unitLimit: p.unitLimit,
        unitLimitLabel: p.unitLimit === -1 ? 'غير محدود' : String(p.unitLimit),
        allowExtraUsers: p.allowExtraUsers,
        extraUserPriceEgp: p.extraUserPriceEgp ?? this.env.extraUserPriceEgp,
      })),
      durationDiscounts: { 6: 0.16, 12: 0.2 }, // first purchase only
      volumeTiers: [
        { minUsers: 35, pct: 0.1 },
        { minUsers: 100, pct: 0.15 },
        { minUsers: 1000, pct: 0.23 },
      ],
      note: 'تُطبَّق أعلى نسبة خصم مؤهلة فقط (لا يتم جمع الخصومات)',
    };
  }

  // ----------------------------------------------------------------- preview

  /**
   * Transparent pricing preview using the shared discount engine.
   * `firstTime` comes from the tenant's server-side flag — the client
   * cannot claim a first-time discount.
   */
  async preview(tenantId: string, planId: string, months: 1 | 6 | 12, users: number): Promise<PricingBreakdown> {
    const [plan, tenant] = await Promise.all([
      this.prisma.plan.findUnique({ where: { id: planId } }),
      this.prisma.tenant.findUniqueOrThrow({ where: { id: tenantId } }),
    ]);
    if (!plan) throw new BadRequestException({ code: 'INVALID_PLAN', message: 'Plan not found' });

    return calcSubscriptionPrice({
      planMonthlyEgp: plan.monthlyPriceEgp,
      months,
      users,
      planUserLimit: plan.userLimit,
      allowExtraUsers: plan.allowExtraUsers,
      firstTime: !tenant.firstTimeDiscountUsed,
    });
  }

  // ---------------------------------------------------------------- payments

  async createPayment(
    user: AuthUser,
    dto: { planId: string; months: 1 | 6 | 12; referenceNumber?: string },
    ip?: string,
  ) {
    const tenant = await this.prisma.tenant.findUniqueOrThrow({
      where: { id: user.tenantId },
      include: { subscription: true, _count: { select: { users: true } } },
    });
    const plan = await this.prisma.plan.findUnique({ where: { id: dto.planId } });
    if (!plan) throw new BadRequestException({ code: 'INVALID_PLAN', message: 'Plan not found' });

    const breakdown = await this.preview(tenant.id, plan.id, dto.months, tenant._count.users);

    // one pending payment at a time
    const pending = await this.prisma.payment.findFirst({
      where: { tenantId: tenant.id, status: { in: ['PENDING', 'UNDER_REVIEW'] } },
    });
    if (pending) {
      throw new BadRequestException({
        code: 'PAYMENT_PENDING',
        message: 'You already have a payment under review. Please wait for the owner confirmation.',
      });
    }

    const payment = await this.prisma.payment.create({
      data: {
        tenantId: tenant.id,
        planId: plan.id,
        durationMonths: dto.months,
        amountEgp: breakdown.totalEgp,
        referenceNumber: dto.referenceNumber ?? null,
        status: 'PENDING',
        discountSnapshot: breakdown as unknown as import('@prisma/client').Prisma.InputJsonValue,
      },
    });

    await this.notifications.notifyOwner({
      type: 'PAYMENT_SUBMITTED',
      title: 'New payment awaiting review',
      body: `"${tenant.name}" submitted a payment of ${breakdown.totalEgp} EGP (${plan.nameEn}, ${dto.months} month(s)).`,
      entity: 'payment',
      entityId: payment.id,
    });
    await this.email.notifyOwner(
      'Insent CRM — new payment awaiting review',
      `Company: ${tenant.name}\nPlan: ${plan.nameEn} (${dto.months} months)\nAmount: ${breakdown.totalEgp} EGP\nPayment id: ${payment.id}`,
    );
    await this.audit.log({
      tenantId: tenant.id, actorType: 'USER', actorId: user.id,
      action: 'payment.created', entity: 'payment', entityId: payment.id,
      after: { amountEgp: breakdown.totalEgp, planId: plan.id, months: dto.months }, ip,
    });
    return payment;
  }

  async uploadReceipt(paymentId: string, file: Express.Multer.File, user: AuthUser, ip?: string) {
    const payment = await this.prisma.payment.findFirst({
      where: { id: paymentId, tenantId: user.tenantId },
    });
    if (!payment) throw new NotFoundException({ code: 'PAYMENT_NOT_FOUND', message: 'Payment not found' });
    if (payment.status !== 'PENDING' && payment.status !== 'UNDER_REVIEW') {
      throw new BadRequestException({ code: 'PAYMENT_CLOSED', message: 'This payment is already processed' });
    }

    const stored = await this.storage.save(user.tenantId, 'receipt', file);
    await this.prisma.paymentReceipt.create({
      data: {
        paymentId: payment.id,
        filePath: stored.path,
        originalName: stored.originalName,
        mimeType: stored.mimeType,
        sizeBytes: BigInt(stored.sizeBytes),
        uploadedByUserId: user.id,
      },
    });
    // The payment itself stays PENDING — uploading a receipt NEVER activates
    // anything. The owner reviews and approves in the separate Owner Console.
    await this.audit.log({
      tenantId: user.tenantId, actorType: 'USER', actorId: user.id,
      action: 'payment.receipt_uploaded', entity: 'payment', entityId: payment.id,
      after: { file: stored.path }, ip,
    });
    return { ok: true as const, receipt: { id: stored.path, originalName: stored.originalName } };
  }

  async payments(user: AuthUser, page = 1, pageSize = 20) {
    const [items, total] = await this.prisma.$transaction([
      this.prisma.payment.findMany({
        where: { tenantId: user.tenantId },
        include: {
          plan: { select: { nameAr: true, nameEn: true } },
          receipts: { orderBy: { createdAt: 'desc' }, take: 1 },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.payment.count({ where: { tenantId: user.tenantId } }),
    ]);
    return {
      items: items.map((p) => ({
        id: p.id,
        status: p.status,
        amountEgp: Number(p.amountEgp),
        durationMonths: p.durationMonths,
        planNameAr: p.plan.nameAr,
        planNameEn: p.plan.nameEn,
        referenceNumber: p.referenceNumber,
        rejectionReason: p.rejectionReason,
        reviewedAt: p.reviewedAt,
        createdAt: p.createdAt,
        receipt: p.receipts[0]
          ? {
              id: p.receipts[0].id,
              originalName: p.receipts[0].originalName,
              mimeType: p.receipts[0].mimeType,
              sizeBytes: Number(p.receipts[0].sizeBytes),
            }
          : null,
      })),
      total,
      page,
      pageSize,
    };
  }

  async cancelPayment(paymentId: string, user: AuthUser, ip?: string) {
    const payment = await this.prisma.payment.findFirst({
      where: { id: paymentId, tenantId: user.tenantId },
    });
    if (!payment) throw new NotFoundException({ code: 'PAYMENT_NOT_FOUND', message: 'Payment not found' });
    if (payment.status !== 'PENDING') {
      throw new BadRequestException({ code: 'PAYMENT_CLOSED', message: 'Only pending payments can be cancelled' });
    }
    await this.prisma.payment.update({
      where: { id: payment.id },
      data: { status: 'CANCELLED', cancelledAt: new Date() },
    });
    await this.audit.log({
      tenantId: user.tenantId, actorType: 'USER', actorId: user.id,
      action: 'payment.cancelled', entity: 'payment', entityId: payment.id, ip,
    });
    return { ok: true as const };
  }

  /** Receipt download — only the owning tenant's admins may download it. */
  async openReceipt(paymentId: string, receiptId: string, user: AuthUser) {
    if (user.role !== 'COMPANY_ADMIN') {
      throw new ForbiddenException({ code: 'PERMISSION_DENIED', message: 'Admins only' });
    }
    const receipt = await this.prisma.paymentReceipt.findFirst({
      where: { id: receiptId, paymentId, payment: { tenantId: user.tenantId } },
    });
    if (!receipt) throw new NotFoundException({ code: 'RECEIPT_NOT_FOUND', message: 'Receipt not found' });
    const file = await this.storage.open(receipt.filePath);
    return { file, mimeType: receipt.mimeType, originalName: receipt.originalName };
  }

  // ------------------------------------------------------------ instructions

  /**
   * InstaPay payment instructions shown to the customer before payment.
   * Values come from owner configuration; when missing the UI shows a
   * "pending configuration" state (never fake account data).
   */
  instapayInstructions() {
    const configured = Boolean(
      this.env.instapayAccountName && this.env.instapayAccountNumber && this.env.instapayBankName,
    );
    return {
      configured,
      accountName: this.env.instapayAccountName ?? null,
      accountNumber: this.env.instapayAccountNumber ?? null,
      bankName: this.env.instapayBankName ?? null,
      steps: [
        'اختر الباقة ومدة الاشتراك واحسب السعر النهائي',
        'حوّل المبلغ عبر InstaPay إلى حساب المنصة',
        'ارفع صورة إيصال التحويل وأدخل الرقم المرجعي',
        'يراجع مالك المنصة الإيصال ويتم تفعيل الاشتراك',
      ],
    };
  }

  // -------------------------------------------------------------- subscription

  async mySubscription(tenantId: string) {
    const tenant = await this.prisma.tenant.findUniqueOrThrow({
      where: { id: tenantId },
      include: {
        subscription: { include: { plan: true } },
        trialUsage: true,
        storageUsage: true,
        _count: { select: { users: true } },
      },
    });
    const unitCount = await this.prisma.withTenant(tenantId, (tx) =>
      tx.unit.count({ where: { deletedAt: null } }),
    );
    const sub = tenant.subscription;
    const plan = sub?.plan;
    return {
      status: sub?.status ?? 'NONE',
      plan: plan
        ? {
            id: plan.id,
            code: plan.code,
            nameAr: plan.nameAr,
            nameEn: plan.nameEn,
            monthlyPriceEgp: plan.monthlyPriceEgp,
            userLimit: plan.userLimit,
            unitLimit: plan.unitLimit,
          }
        : null,
      startedAt: sub?.startedAt ?? null,
      expiresAt: sub?.expiresAt ?? null,
      trialEndsAt: tenant.trialEndsAt,
      usage: {
        users: tenant._count.users,
        userLimit: plan?.userLimit ?? 0,
        units: unitCount,
        unitLimit: plan?.unitLimit ?? 0,
        unitLimitLabel: plan?.unitLimit === -1 ? 'غير محدود' : String(plan?.unitLimit ?? 0),
        storageBytes: Number(tenant.storageUsage?.bytesUsed ?? 0),
        filesCount: tenant.storageUsage?.filesCount ?? 0,
        importExportUsed: tenant.trialUsage?.importExportCount ?? 0,
        importExportLimit: sub?.status === 'TRIAL' ? this.env.trialImportExportLimit : null,
      },
    };
  }
}
