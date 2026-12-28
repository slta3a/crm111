import { BadRequestException, Injectable, NotFoundException, StreamableFile } from '@nestjs/common';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { OwnerPrismaService } from '../../common/owner-prisma.module';
import { OwnerAuditService } from '../../common/owner-audit.service';
import { NotificationService } from './notification.service';
import { EnvService } from '../../config/env.service';
import type { OwnerUser } from '../../common/owner-auth.guard';

/**
 * Payment review — the heart of the manual InstaPay verification flow.
 *
 * Approving a payment activates the subscription transactionally:
 *   payment → APPROVED, subscription → ACTIVE with expiry computed from the
 *   paid duration, tenant → ACTIVE, first-time discount flag consumed.
 * A receipt upload alone NEVER activates anything (enforced in the main API).
 */
@Injectable()
export class PaymentsService {
  constructor(
    private readonly prisma: OwnerPrismaService,
    private readonly audit: OwnerAuditService,
    private readonly notifications: NotificationService,
    private readonly env: EnvService,
  ) {}

  async queue(
    status: 'PENDING' | 'UNDER_REVIEW' | 'APPROVED' | 'REJECTED' | 'CANCELLED' | 'ALL' = 'PENDING',
    page = 1,
    pageSize = 20,
  ) {
    const where =
      status === 'ALL'
        ? {}
        : ({ status } as { status: 'PENDING' | 'UNDER_REVIEW' | 'APPROVED' | 'REJECTED' | 'CANCELLED' });
    const [items, total] = await this.prisma.$transaction([
      this.prisma.payment.findMany({
        where,
        include: {
          tenant: { select: { id: true, name: true, status: true, locale: true } },
          plan: { select: { nameAr: true, nameEn: true, monthlyPriceEgp: true } },
          receipts: { orderBy: { createdAt: 'desc' }, take: 1 },
        },
        orderBy: { createdAt: 'asc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.payment.count({ where }),
    ]);
    return {
      items: items.map((p) => ({
        id: p.id,
        status: p.status,
        amountEgp: Number(p.amountEgp),
        durationMonths: p.durationMonths,
        referenceNumber: p.referenceNumber,
        discountSnapshot: p.discountSnapshot,
        createdAt: p.createdAt,
        reviewedAt: p.reviewedAt,
        rejectionReason: p.rejectionReason,
        company: { id: p.tenant.id, name: p.tenant.name, status: p.tenant.status },
        plan: { nameAr: p.plan.nameAr, nameEn: p.plan.nameEn },
        receipt: p.receipts[0]
          ? { id: p.receipts[0].id, mimeType: p.receipts[0].mimeType, originalName: p.receipts[0].originalName, sizeBytes: Number(p.receipts[0].sizeBytes) }
          : null,
      })),
      total,
      page,
      pageSize,
    };
  }

  async detail(id: string) {
    const payment = await this.prisma.payment.findUnique({
      where: { id },
      include: {
        tenant: { select: { id: true, name: true, locale: true } },
        plan: true,
        receipts: { orderBy: { createdAt: 'desc' } },
      },
    });
    if (!payment) throw new NotFoundException({ code: 'PAYMENT_NOT_FOUND', message: 'Payment not found' });
    return {
      id: payment.id,
      status: payment.status,
      amountEgp: Number(payment.amountEgp),
      durationMonths: payment.durationMonths,
      referenceNumber: payment.referenceNumber,
      discountSnapshot: payment.discountSnapshot,
      createdAt: payment.createdAt,
      company: payment.tenant,
      plan: { code: payment.plan.code, nameAr: payment.plan.nameAr, nameEn: payment.plan.nameEn },
      receipts: payment.receipts.map((r) => ({
        id: r.id,
        mimeType: r.mimeType,
        originalName: r.originalName,
        sizeBytes: Number(r.sizeBytes),
        createdAt: r.createdAt,
      })),
    };
  }

  /** Stream the uploaded receipt (authorized owner eyes only). */
  async openReceipt(paymentId: string, receiptId: string): Promise<{ file: StreamableFile; mimeType: string }> {
    const receipt = await this.prisma.paymentReceipt.findFirst({
      where: { id: receiptId, paymentId },
    });
    if (!receipt) throw new NotFoundException({ code: 'RECEIPT_NOT_FOUND', message: 'Receipt not found' });
    const absPath = resolve(process.cwd(), this.env.storageDir, receipt.filePath);
    if (!absPath.startsWith(resolve(process.cwd(), this.env.storageDir))) {
      throw new NotFoundException({ code: 'RECEIPT_NOT_FOUND', message: 'Receipt not found' });
    }
    try {
      const info = await stat(absPath);
      if (!info.isFile()) throw new Error('not a file');
    } catch {
      throw new NotFoundException({ code: 'RECEIPT_NOT_FOUND', message: 'Receipt file missing' });
    }
    return { file: new StreamableFile(createReadStream(absPath)), mimeType: receipt.mimeType };
  }

  async approve(paymentId: string, owner: OwnerUser, ip?: string) {
    const payment = await this.prisma.payment.findUnique({
      where: { id: paymentId },
      include: { tenant: true, plan: true },
    });
    if (!payment) throw new NotFoundException({ code: 'PAYMENT_NOT_FOUND', message: 'Payment not found' });
    if (payment.status !== 'PENDING' && payment.status !== 'UNDER_REVIEW') {
      throw new BadRequestException({ code: 'PAYMENT_CLOSED', message: `Payment already ${payment.status}` });
    }

    const startedAt = new Date();
    const expiresAt = new Date(startedAt.getTime() + payment.durationMonths * 30 * 86400000);
    const discount = (payment.discountSnapshot ?? {}) as { firstTimeDiscountApplied?: boolean };
    const firstTimeApplied = discount.firstTimeDiscountApplied === true;

    // Transaction: everything succeeds together or nothing changes.
    await this.prisma.$transaction(async (tx) => {
      await tx.payment.update({
        where: { id: paymentId },
        data: { status: 'APPROVED', reviewedByOwnerId: owner.id, reviewedAt: startedAt },
      });
      const existingSub = await tx.subscription.findUnique({ where: { tenantId: payment.tenantId } });
      if (existingSub) {
        // renewal extends from the later of (now, current expiry)
        const base = existingSub.expiresAt && existingSub.expiresAt > startedAt ? existingSub.expiresAt : startedAt;
        const renewedExpiry = new Date(base.getTime() + payment.durationMonths * 30 * 86400000);
        await tx.subscription.update({
          where: { tenantId: payment.tenantId },
          data: {
            planId: payment.planId,
            status: 'ACTIVE',
            durationMonths: payment.durationMonths,
            pricePaidEgp: payment.amountEgp,
            discountAppliedPct: (payment.discountSnapshot as { appliedDiscountPct?: number })?.appliedDiscountPct ?? 0,
            firstTimeDiscountApplied: firstTimeApplied,
            startedAt: existingSub.startedAt ?? startedAt,
            expiresAt: renewedExpiry,
            activatedAt: startedAt,
            activatedByOwnerId: owner.id,
          },
        });
      } else {
        await tx.subscription.create({
          data: {
            tenantId: payment.tenantId,
            planId: payment.planId,
            status: 'ACTIVE',
            durationMonths: payment.durationMonths,
            pricePaidEgp: payment.amountEgp,
            firstTimeDiscountApplied: firstTimeApplied,
            startedAt,
            expiresAt,
            activatedAt: startedAt,
            activatedByOwnerId: owner.id,
          },
        });
      }
      await tx.tenant.update({
        where: { id: payment.tenantId },
        data: { status: 'ACTIVE', ...(firstTimeApplied ? { firstTimeDiscountUsed: true } : {}) },
      });
    });

    await this.notifications.notifyTenantAdmins(
      payment.tenantId,
      'PAYMENT_APPROVED',
      'تم تفعيل الاشتراك',
      `تم تأكيد الدفع وتفعيل اشتراك "${payment.tenant.name}" بنجاح.`,
    );

    await this.audit.log({
      ownerId: owner.id,
      action: 'payment.approved',
      entity: 'payment',
      entityId: paymentId,
      after: { tenantId: payment.tenantId, amountEgp: Number(payment.amountEgp), months: payment.durationMonths },
      ip,
    });

    return { ok: true as const, subscriptionStatus: 'ACTIVE', expiresAt };
  }

  async reject(paymentId: string, reason: string, owner: OwnerUser, ip?: string) {
    const payment = await this.prisma.payment.findUnique({ where: { id: paymentId } });
    if (!payment) throw new NotFoundException({ code: 'PAYMENT_NOT_FOUND', message: 'Payment not found' });
    if (payment.status !== 'PENDING' && payment.status !== 'UNDER_REVIEW') {
      throw new BadRequestException({ code: 'PAYMENT_CLOSED', message: `Payment already ${payment.status}` });
    }
    await this.prisma.payment.update({
      where: { id: paymentId },
      data: { status: 'REJECTED', rejectionReason: reason, reviewedByOwnerId: owner.id, reviewedAt: new Date() },
    });
    await this.notifications.notifyTenantAdmins(
      payment.tenantId,
      'PAYMENT_REJECTED',
      'تم رفض إيصال الدفع',
      `تم رفض الإيصال للأسباب التالية: ${reason}. يمكنك رفع إيصال جديد.`,
    );
    await this.audit.log({
      ownerId: owner.id,
      action: 'payment.rejected',
      entity: 'payment',
      entityId: paymentId,
      after: { reason },
      ip,
    });
    return { ok: true as const };
  }
}
