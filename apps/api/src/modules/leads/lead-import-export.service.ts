import { BadRequestException, ForbiddenException, HttpException, Injectable } from '@nestjs/common';
import { canImportExport, normalizeEgyptianPhone, parseCsv, serializeCsv, CSV_BOM, type LeadStatus } from '@insent/shared';
import { PrismaService } from '../../common/prisma/prisma.module';
import { AuditService } from '../../common/audit/audit.service';
import { EnvService } from '../../config/env.service';
import type { AuthUser } from '../../common/decorators/auth.decorators';
import { hasPermission } from '@insent/shared';
import type { LeadQuerySchema } from '../dto';
import type { z } from 'zod';
import { LeadsService } from './leads.service';

type LeadQueryDto = z.infer<typeof LeadQuerySchema>;

/** Accepted CSV column aliases (Arabic + English). */
const COLUMN_ALIASES: Record<string, string> = {
  name: 'fullName', 'الاسم': 'fullName', 'اسم العميل': 'fullName', full_name: 'fullName',
  phone: 'phone', 'الهاتف': 'phone', 'رقم الهاتف': 'phone', 'الموبايل': 'phone', mobile: 'phone',
  email: 'email', 'البريد': 'email', 'الايميل': 'email',
  budget: 'budgetEgp', 'الميزانية': 'budgetEgp', 'السكور': 'budgetEgp',
  location: 'preferredLocation', 'الموقع': 'preferredLocation', 'المدينة': 'preferredLocation',
  'unit type': 'preferredUnitType', 'نوع الوحدة': 'preferredUnitType',
  project: 'projectName', 'المشروع': 'projectName',
  source: 'sourceKey', 'المصدر': 'sourceKey',
  notes: 'notes', 'ملاحظات': 'notes',
  status: 'status', 'الحالة': 'status',
};

const UNIT_TYPES: Record<string, string> = {
  شقة: 'APARTMENT', apartment: 'APARTMENT', فيلا: 'VILLA', villa: 'VILLA',
  تاونهاوس: 'TOWNHOUSE', townhouse: 'TOWNHOUSE', دوبلكس: 'DUPLEX', duplex: 'DUPLEX',
  استوديو: 'STUDIO', studio: 'STUDIO', بنتهاوس: 'PENTHOUSE', penthouse: 'PENTHOUSE',
  شاليه: 'CHALET', chalet: 'CHALET', تجاري: 'COMMERCIAL', commercial: 'COMMERCIAL',
  إداري: 'ADMINISTRATIVE', administrative: 'ADMINISTRATIVE', admin: 'ADMINISTRATIVE',
  أرض: 'LAND', land: 'LAND',
};

const STATUS_ALIASES: Record<string, LeadStatus> = {
  new: 'NEW', جديد: 'NEW',
  contacted: 'CONTACTED', تم_التواصل: 'CONTACTED',
  qualified: 'QUALIFIED', مؤهل: 'QUALIFIED',
  unqualified: 'UNQUALIFIED', غير_مؤهل: 'UNQUALIFIED',
  'follow-up': 'FOLLOW_UP', follow_up: 'FOLLOW_UP', متابعة: 'FOLLOW_UP',
  site_visit: 'SITE_VISIT', زيارة: 'SITE_VISIT',
  booking: 'BOOKING', حجز: 'BOOKING',
  contract: 'CONTRACT', عقد: 'CONTRACT',
  rejected: 'REJECTED', مرفوض: 'REJECTED',
};

@Injectable()
export class LeadImportExportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly leads: LeadsService,
    private readonly audit: AuditService,
    private readonly env: EnvService,
  ) {}

  // ------------------------------------------------------------------ gate

  /**
   * Role + subscription gate (no slot consumed yet).
   */
  private async checkGate(user: AuthUser, type: 'IMPORT' | 'EXPORT'): Promise<void> {
    const permission = type === 'IMPORT' ? 'leads.import' : 'leads.export';
    if (!hasPermission(user.role, permission)) {
      throw new ForbiddenException({
        code: 'PERMISSION_DENIED',
        message: 'Your role cannot perform this operation.',
      });
    }

    const tenant = await this.prisma.tenant.findUniqueOrThrow({
      where: { id: user.tenantId },
      include: { subscription: true },
    });
    const subscription = tenant.subscription;
    const now = new Date();
    const trialActive = tenant.trialEndsAt > now;
    const paidActive = subscription?.status === 'ACTIVE' && !!subscription.expiresAt && subscription.expiresAt > now;

    const decision = canImportExport({
      hasRolePermission: true,
      subscriptionActive: paidActive,
      trialActive,
      importExportCount: 0, // re-checked atomically in reserveSlot
      limit: this.env.trialImportExportLimit,
    });
    if (!decision.allowed) {
      throw new HttpException(
        {
          code: decision.reason,
          message:
            decision.reason === 'TRIAL_LIMIT_REACHED'
              ? `Reached the trial limit of ${this.env.trialImportExportLimit} import/export operations. Activate your subscription for unlimited access.`
              : 'Your subscription is inactive. Activate your subscription to import or export leads.',
        },
        402,
      );
    }
  }

  /**
   * Atomically reserve one trial import/export slot.
   *
   * The conditional `updateMany` (count < limit, +1) is a single SQL
   * UPDATE … WHERE import_export_count < limit — two concurrent requests
   * can never both take the last slot. A missing row means the first-ever
   * operation; the INSERT races safely on the unique constraint.
   */
  private async reserveSlot(user: AuthUser, type: 'IMPORT' | 'EXPORT'): Promise<void> {
    const tenant = await this.prisma.tenant.findUniqueOrThrow({
      where: { id: user.tenantId },
      include: { subscription: true },
    });
    const paidActive =
      tenant.subscription?.status === 'ACTIVE' &&
      !!tenant.subscription.expiresAt &&
      tenant.subscription.expiresAt > new Date();
    if (paidActive) return; // unlimited after paid activation

    const limit = this.env.trialImportExportLimit;
    const now = new Date();
    const updated = await this.prisma.trialUsage.updateMany({
      where: { tenantId: tenant.id, importExportCount: { lt: limit } },
      data: { importExportCount: { increment: 1 }, lastOperationAt: now },
    });
    if (updated.count === 0) {
      try {
        await this.prisma.trialUsage.create({
          data: { tenantId: tenant.id, importExportCount: 1, lastOperationAt: now },
        });
      } catch {
        // Row exists now (concurrent first-op) — retry the conditional update.
        const retry = await this.prisma.trialUsage.updateMany({
          where: { tenantId: tenant.id, importExportCount: { lt: limit } },
          data: { importExportCount: { increment: 1 }, lastOperationAt: now },
        });
        if (retry.count === 0) this.throwLimitReached();
      }
    }

    await this.prisma.leadImportExport.create({
      data: { tenantId: tenant.id, userId: user.id, type, status: 'PENDING' },
    });
  }

  private throwLimitReached(): never {
    throw new HttpException(
      {
        code: 'TRIAL_LIMIT_REACHED',
        message: `Reached the trial limit of ${this.env.trialImportExportLimit} import/export operations. Activate your subscription for unlimited access.`,
      },
      402,
    );
  }

  // ---------------------------------------------------------------- import

  async importCsv(file: { buffer: Buffer; originalname: string }, user: AuthUser, ip?: string) {
    await this.checkGate(user, 'IMPORT');

    const text = file.buffer.toString('utf8');
    const rows = parseCsv(text);
    if (rows.length === 0) {
      throw new BadRequestException({ code: 'EMPTY_CSV', message: 'The CSV file contains no rows' });
    }

    // Validation passed — the trial slot is only consumed now.
    await this.reserveSlot(user, 'IMPORT');

    const sources = await this.prisma.leadSource.findMany({ where: { tenantId: user.tenantId } });
    const projects = await this.prisma.project.findMany({
      where: { tenantId: user.tenantId, deletedAt: null },
      select: { id: true, name: true },
    });

    let created = 0;
    let skippedDuplicates = 0;
    let failed = 0;
    const errors: { row: number; error: string }[] = [];

    for (const [index, raw] of rows.entries()) {
      const record: Record<string, string> = {};
      for (const [key, value] of Object.entries(raw)) {
        const mapped = COLUMN_ALIASES[key.trim().toLowerCase()] ?? COLUMN_ALIASES[key.trim()];
        if (mapped) record[mapped] = value.trim();
      }
      const rowNumber = index + 2; // +1 header, +1 1-based

      const phone = normalizeEgyptianPhone(record.phone ?? '');
      if (!phone) {
        failed += 1;
        errors.push({ row: rowNumber, error: 'invalid Egyptian phone number' });
        continue;
      }
      if (!record.fullName || record.fullName.length < 2) {
        failed += 1;
        errors.push({ row: rowNumber, error: 'missing name' });
        continue;
      }

      const duplicate = await this.prisma.withTenant(user.tenantId, (tx) =>
        tx.lead.findFirst({ where: { normalizedPhone: phone, deletedAt: null, mergedIntoId: null } }),
      );
      if (duplicate) {
        skippedDuplicates += 1;
        continue;
      }

      const source = sources.find((s) => s.key === record.sourceKey?.toLowerCase()) ?? sources.find((s) => s.key === 'manual');
      const project = projects.find((p) => p.name === record.projectName);
      const unitType = record.preferredUnitType
        ? UNIT_TYPES[record.preferredUnitType.toLowerCase() as keyof typeof UNIT_TYPES] ?? null
        : null;
      const status = record.status ? STATUS_ALIASES[record.status.toLowerCase() as keyof typeof STATUS_ALIASES] : undefined;
      const budget = record.budgetEgp ? Number(record.budgetEgp.replace(/[^\d.]/g, '')) : null;

      try {
        await this.leads.create(
          {
            fullName: record.fullName,
            phone,
            email: record.email || null,
            budgetEgp: budget && !Number.isNaN(budget) ? budget : null,
            preferredLocation: record.preferredLocation || null,
            preferredUnitType: (unitType as never) ?? null,
            projectId: project?.id ?? null,
            sourceKey: source?.key ?? 'manual',
            assignedSalesId: null,
            priority: 'MEDIUM',
            notes: record.notes || undefined,
            status: status ?? 'NEW',
          },
          user,
          ip,
        );
        created += 1;
      } catch (err) {
        if (err instanceof HttpException && (err.getResponse() as { code?: string }).code === 'DUPLICATE_LEAD') {
          skippedDuplicates += 1;
        } else {
          failed += 1;
          errors.push({ row: rowNumber, error: err instanceof Error ? err.message : 'unknown' });
        }
      }
    }

    await this.markCompleted(user.tenantId, user.id, 'IMPORT', created);
    await this.audit.log({
      tenantId: user.tenantId, actorType: 'USER', actorId: user.id,
      action: 'lead.imported', entity: 'lead', entityId: null,
      after: { created, skippedDuplicates, failed }, ip,
    });

    return { created, skippedDuplicates, failed, errors: errors.slice(0, 25) };
  }

  // ---------------------------------------------------------------- export

  async exportCsv(query: LeadQueryDto, user: AuthUser, ip?: string): Promise<{ csv: string; filename: string }> {
    await this.checkGate(user, 'EXPORT');

    // Full export: page through every matching row (filters + role scope
    // still apply) — no pagination cap, hard safety cap of 20,000 rows.
    const all: Record<string, unknown>[] = [];
    let page = 1;
    for (;;) {
      const batch = await this.leads.list({ ...query, page, pageSize: 100 }, user);
      all.push(...(batch.items as unknown as Record<string, unknown>[]));
      if (batch.items.length < 100 || all.length >= 20000) break;
      page += 1;
    }
    await this.reserveSlot(user, 'EXPORT');

    const columns = ['fullName', 'phone', 'email', 'status', 'priority', 'sourceName', 'projectName', 'assignedSalesName', 'budgetEgp', 'preferredLocation', 'preferredUnitType', 'lastContactedAt', 'nextFollowUpAt', 'createdAt'];
    const csv = CSV_BOM + serializeCsv(all, columns);

    await this.markCompleted(user.tenantId, user.id, 'EXPORT', all.length);
    await this.audit.log({
      tenantId: user.tenantId, actorType: 'USER', actorId: user.id,
      action: 'lead.exported', entity: 'lead', entityId: null,
      after: { count: all.length }, ip,
    });

    return { csv, filename: `insent-leads-${new Date().toISOString().slice(0, 10)}.csv` };
  }

  private async markCompleted(tenantId: string, userId: string, type: 'IMPORT' | 'EXPORT', rowCount: number) {
    const latest = await this.prisma.leadImportExport.findFirst({
      where: { tenantId, userId, type, status: 'PENDING' },
      orderBy: { createdAt: 'desc' },
    });
    if (latest) {
      await this.prisma.leadImportExport.update({
        where: { id: latest.id },
        data: { status: 'COMPLETED', rowCount, completedAt: new Date() },
      });
    }
  }
}
