import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { z } from 'zod';
import { randomBytes } from 'node:crypto';
import { PrismaService } from '../../common/prisma/prisma.module';
import { AuditService } from '../../common/audit/audit.service';
import { CryptoService } from '../../common/crypto/crypto.service';
import { NotificationService } from '../../common/notifications/notification.service';
import { DistributionService } from '../leads/distribution.service';
import { normalizeEgyptianPhone } from '@insent/shared';
import type { AuthUser } from '../../common/decorators/auth.decorators';
import { CONNECTORS } from './connectors/connectors';

export const ConnectIntegrationSchema = z.object({
  credentials: z.record(z.string(), z.unknown()),
});

export const PROVIDERS = [
  'META_MARKETING', 'FACEBOOK_LEAD_ADS', 'INSTAGRAM', 'TIKTOK_LEADS', 'WHATSAPP_CLOUD',
] as const;

export type Provider = (typeof PROVIDERS)[number];

@Injectable()
export class IntegrationsService {
  private readonly logger = new Logger(IntegrationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly crypto: CryptoService,
    private readonly notifications: NotificationService,
    private readonly distribution: DistributionService,
  ) {}

  /** List integrations for the tenant. Credentials never leave the server. */
  async list(user: AuthUser) {
    const rows = await this.prisma.integration.findMany({
      where: { tenantId: user.tenantId },
      orderBy: { createdAt: 'asc' },
    });
    return {
      items: rows.map((r) => ({
        id: r.id,
        provider: r.provider,
        status: r.status,
        ownerApproved: r.ownerApproved,
        lastError: r.lastError,
        lastCheckedAt: r.lastCheckedAt,
        connectedAt: r.connectedAt,
        // masked hint only — never the credentials themselves
        hint: this.credentialHint(r.credentialsEnc),
        webhookUrl: `${r.provider ? `/v1/webhooks/${r.provider.toLowerCase()}/${user.tenantId}` : null}`,
      })),
      pendingOwnerApproval: rows.some((r) => r.credentialsEnc && !r.ownerApproved),
    };
  }

  /**
   * Store credentials (encrypted) for a provider. The integration stays
   * PENDING_CONFIGURATION until the platform owner approves the connection
   * in the Owner Console — per the product's activation policy.
   */
  async connect(provider: Provider, credentials: Record<string, unknown>, user: AuthUser, ip?: string) {
    const connector = CONNECTORS[provider];
    if (!connector) throw new BadRequestException({ code: 'UNKNOWN_PROVIDER', message: 'Unknown integration provider' });

    const integrationKey = `${user.tenantId}:${provider}:tenant`;
    const existing = await this.prisma.integration.findUnique({ where: { integrationKey } });
    const credentialsEnc = this.crypto.encryptJson(credentials);

    await this.prisma.integration.upsert({
      where: { integrationKey },
      create: {
        tenantId: user.tenantId,
        provider,
        integrationKey,
        credentialsEnc,
        webhookSecretEnc: existing?.webhookSecretEnc ?? this.crypto.encryptJson({ secret: randomBytes(32).toString('hex') }),
        status: 'PENDING_CONFIGURATION',
        lastError: null,
      },
      update: { credentialsEnc, status: 'PENDING_CONFIGURATION', lastError: null },
    });

    await this.notifications.notifyOwner({
      type: 'INTEGRATION_ERROR',
      title: 'Integration approval requested',
      body: `Company ${user.tenantId} requests activation of ${provider}. Review it in the integrations screen.`,
    });
    await this.audit.log({
      tenantId: user.tenantId, actorType: 'USER', actorId: user.id,
      action: 'integration.connected', entity: 'integration', entityId: integrationKey,
      after: { provider }, ip,
    });
    return {
      status: 'PENDING_CONFIGURATION' as const,
      message: 'تم حفظ بيانات الربط. سيتم التنشيط بعد موافقة مالك المنصة.',
    };
  }

  async disconnect(provider: Provider, user: AuthUser, ip?: string) {
    const integrationKey = `${user.tenantId}:${provider}:tenant`;
    const row = await this.prisma.integration.findUnique({ where: { integrationKey } });
    if (!row) throw new NotFoundException({ code: 'INTEGRATION_NOT_FOUND', message: 'Integration not found' });
    await this.prisma.integration.update({
      where: { id: row.id },
      data: { credentialsEnc: null, status: 'DISABLED', connectedAt: null, lastError: null },
    });
    await this.audit.log({
      tenantId: user.tenantId, actorType: 'USER', actorId: user.id,
      action: 'integration.disconnected', entity: 'integration', entityId: row.id, ip,
    });
    return { ok: true as const };
  }

  /**
   * Manual sync: attempts a REAL provider API call and imports the leads it
   * returns. Only CONNECTED integrations may sync — never fabricates data.
   */
  async sync(provider: Provider, user: AuthUser, ip?: string) {
    const integrationKey = `${user.tenantId}:${provider}:tenant`;
    const row = await this.prisma.integration.findUnique({ where: { integrationKey } });
    if (!row) throw new NotFoundException({ code: 'INTEGRATION_NOT_FOUND', message: 'Integration not found' });
    if (row.status !== 'CONNECTED') {
      throw new BadRequestException({
        code: 'NOT_CONNECTED',
        message: 'هذا الربط غير مفعّل بعد (في انتظار الموافقة أو بيانات صحيحة) / Integration is not active yet.',
      });
    }
    const connector = CONNECTORS[provider];
    const credentials = this.crypto.decryptJson<Record<string, unknown>>(row.credentialsEnc) ?? {};
    const result = await connector.fetchLeads(credentials);
    if (!result.ok || !result.data) {
      await this.prisma.integration.update({
        where: { id: row.id },
        data: { status: 'ERROR', lastError: result.error ?? 'unknown', lastCheckedAt: new Date() },
      });
      throw new BadRequestException({
        code: 'SYNC_FAILED',
        message: result.error ?? 'Provider sync failed',
      });
    }

    // import one lead per external record (dedup by phone)
    let imported = 0;
    for (const external of result.data) {
      const normalized = normalizeEgyptianPhone(external.phone);
      if (!normalized) continue;
      const dup = await this.prisma.withTenant(user.tenantId, (tx) =>
        tx.lead.findFirst({ where: { normalizedPhone: normalized, deletedAt: null, mergedIntoId: null } }),
      );
      if (dup) continue;
      await this.prisma.withTenant(user.tenantId, async (tx) => {
        const source = await this.prisma.leadSource.findFirst({
          where: { tenantId: user.tenantId, key: providerToSourceKey(provider) },
        });
        if (!source) return;
        const lead = await tx.lead.create({
          data: {
            tenantId: user.tenantId,
            fullName: external.fullName,
            rawPhone: external.phone,
            normalizedPhone: normalized,
            email: external.email ?? null,
            sourceId: source.id,
            createdById: user.id,
          },
        });
        await tx.leadActivity.create({
          data: { tenantId: user.tenantId, leadId: lead.id, userId: user.id, type: 'IMPORTED', meta: { provider, externalId: external.externalId } },
        });
        await this.distribution.assignLead(user.tenantId, lead.id, 'NEW_LEAD');
        imported += 1;
      });
    }
    await this.audit.log({
      tenantId: user.tenantId, actorType: 'USER', actorId: user.id,
      action: 'integration.synced', entity: 'integration', entityId: row.id,
      after: { imported }, ip,
    });
    return { imported };
  }

  private credentialHint(credentialsEnc: string | null): string | null {
    if (!credentialsEnc) return null;
    const creds = this.crypto.decryptJson<Record<string, unknown>>(credentialsEnc);
    if (!creds) return null;
    const token = (creds.accessToken ?? creds.apiKey ?? Object.values(creds)[0]) as string | undefined;
    if (typeof token !== 'string' || token.length < 6) return '••••';
    return `${token.slice(0, 3)}••••${token.slice(-3)}`;
  }
}

function providerToSourceKey(provider: Provider): string {
  switch (provider) {
    case 'META_MARKETING': return 'meta_ads';
    case 'FACEBOOK_LEAD_ADS': return 'facebook';
    case 'INSTAGRAM': return 'instagram';
    case 'TIKTOK_LEADS': return 'tiktok';
    case 'WHATSAPP_CLOUD': return 'whatsapp';
  }
}
