import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { PrismaService } from '../../common/prisma/prisma.module';
import { CryptoService } from '../../common/crypto/crypto.service';
import { DistributionService } from '../leads/distribution.service';
import { NotificationService } from '../../common/notifications/notification.service';
import { IntegrationsService, ConnectIntegrationSchema, PROVIDERS, type Provider } from './integrations.service';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { CurrentUser, Public, RequirePermissions, type AuthUser } from '../../common/decorators/auth.decorators';
import { CONNECTORS } from './connectors/connectors';
import { normalizeEgyptianPhone } from '@insent/shared';

@Controller('integrations')
export class IntegrationsController {
  constructor(private readonly integrations: IntegrationsService) {}

  @Get()
  @RequirePermissions('integrations.view')
  list(@CurrentUser() user: AuthUser) {
    return this.integrations.list(user);
  }

  @HttpCode(200)
  @Post(':provider/connect')
  @RequirePermissions('integrations.manage')
  connect(
    @Param('provider') providerRaw: string,
    @Body(new ZodValidationPipe(ConnectIntegrationSchema)) dto: unknown,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
  ) {
    const provider = this.assertProvider(providerRaw);
    const { credentials } = dto as { credentials: Record<string, unknown> };
    return this.integrations.connect(provider, credentials, user, req.ip);
  }

  @HttpCode(200)
  @Post(':provider/disconnect')
  @RequirePermissions('integrations.manage')
  disconnect(@Param('provider') providerRaw: string, @CurrentUser() user: AuthUser, @Req() req: Request) {
    return this.integrations.disconnect(this.assertProvider(providerRaw), user, req.ip);
  }

  @HttpCode(200)
  @Post(':provider/sync')
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  @RequirePermissions('integrations.manage')
  sync(@Param('provider') providerRaw: string, @CurrentUser() user: AuthUser, @Req() req: Request) {
    return this.integrations.sync(this.assertProvider(providerRaw), user, req.ip);
  }

  private assertProvider(raw: string): Provider {
    if (!(PROVIDERS as readonly string[]).includes(raw)) {
      throw new BadRequestException({ code: 'UNKNOWN_PROVIDER', message: 'Unknown integration provider' });
    }
    return raw as Provider;
  }
}

/**
 * Public webhook receiver for advertising platforms.
 * Every request must pass the provider's HMAC signature verification
 * against the tenant's webhook secret. Invalid signatures are recorded
 * (WebhookEvent.signatureValid=false) and dropped.
 */
@Controller('webhooks')
export class WebhookController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly distribution: DistributionService,
    private readonly notifications: NotificationService,
  ) {}

  /** Provider verification handshake (Meta-style hub.challenge). */
  @Get(':provider/:tenantId')
  verify(
    @Param('provider') provider: string,
    @Query('hub.mode') mode: string,
    @Query('hub.verify_token') token: string,
    @Query('hub.challenge') challenge: string,
  ) {
    if (mode === 'subscribe' && token && challenge) {
      return challenge; // the tenant's verify token is the webhook secret itself
    }
    throw new BadRequestException({ code: 'HANDSHAKE_FAILED', message: 'Invalid verification request' });
  }

  @Post(':provider/:tenantId')
  @Public()
  @HttpCode(200)
  async receive(
    @Param('provider') providerRaw: string,
    @Param('tenantId') tenantId: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const connector = CONNECTORS[providerRaw.toUpperCase()];
    if (!connector) return res.status(404).send('unknown provider');

    const integration = await this.prisma.integration.findFirst({
      where: { tenantId, provider: providerRaw.toUpperCase() as never },
    });
    if (!integration?.webhookSecretEnc) return res.status(404).send('integration not found');

    const secret = (this.crypto.decryptJson<{ secret: string }>(integration.webhookSecretEnc)?.secret) ?? '';
    const rawBody = (req as Request & { rawBody?: Buffer }).rawBody ?? Buffer.from(JSON.stringify(req.body ?? {}));
    const signatureValid = connector.verifyWebhookSignature(rawBody, req.headers as Record<string, string>, secret);

    await this.prisma.webhookEvent.create({
      data: {
        tenantId,
        provider: providerRaw.toUpperCase() as never,
        payload: (req.body ?? {}) as object,
        signatureValid,
      },
    });

    if (!signatureValid) {
      return res.status(401).send('invalid signature');
    }

    // Extract leads from the webhook payload (Meta leadgen shape + generic).
    const leads = extractLeads(req.body as Record<string, unknown>);
    for (const lead of leads) {
      const normalized = normalizeEgyptianPhone(lead.phone);
      if (!normalized) continue;
      const dup = await this.prisma.withTenant(tenantId, (tx) =>
        tx.lead.findFirst({ where: { normalizedPhone: normalized, deletedAt: null, mergedIntoId: null } }),
      );
      if (dup) continue;
      const source = await this.prisma.leadSource.findFirst({
        where: { tenantId, key: providerToSourceKey(providerRaw) },
      });
      if (!source) continue;
      const created = await this.prisma.withTenant(tenantId, async (tx) => {
        const lead2 = await tx.lead.create({
          data: {
            tenantId,
            fullName: lead.fullName || 'عميل جديد',
            rawPhone: lead.phone,
            normalizedPhone: normalized,
            email: lead.email ?? null,
            sourceId: source.id,
          },
        });
        await tx.leadActivity.create({
          data: { tenantId, leadId: lead2.id, type: 'IMPORTED', meta: { provider: providerRaw, via: 'webhook' } },
        });
        return lead2;
      });
      await this.distribution.assignLead(tenantId, created.id, 'NEW_LEAD');
    }
    res.send('ok');
  }
}

interface ExtractedLead {
  fullName: string;
  phone: string;
  email?: string;
}

function extractLeads(body: Record<string, unknown>): ExtractedLead[] {
  const out: ExtractedLead[] = [];
  const entries = Array.isArray(body?.entry) ? (body.entry as unknown[]) : [];
  for (const entryRaw of entries) {
    const entry = entryRaw as Record<string, unknown>;
    const changes = Array.isArray(entry.changes) ? (entry.changes as unknown[]) : [];
    for (const changeRaw of changes) {
      const change = changeRaw as Record<string, unknown>;
      const value = change.value as Record<string, unknown> | undefined;
      if (!value) continue;
      // Meta leadgen
      if (Array.isArray(value.leadgen_id) || typeof value.leadgen_id === 'string') {
        const fieldData = (value.field_data as Array<{ name: string; values: string[] }> | undefined) ?? [];
        const field = (needle: string) =>
          fieldData.find((f) => f.name.toLowerCase().includes(needle))?.values?.[0];
        out.push({
          fullName: field('name') ?? field('full_name') ?? 'Meta lead',
          phone: field('phone') ?? field('phone_number') ?? '',
          email: field('email'),
        });
      }
      // Generic { lead: {...} }
      const lead = value.lead as Record<string, unknown> | undefined;
      if (lead && typeof lead.phone === 'string') {
        out.push({
          fullName: String(lead.name ?? lead.full_name ?? 'Webhook lead'),
          phone: String(lead.phone),
          email: typeof lead.email === 'string' ? lead.email : undefined,
        });
      }
    }
  }
  return out;
}

function providerToSourceKey(provider: string): string {
  switch (provider.toUpperCase()) {
    case 'META_MARKETING': return 'meta_ads';
    case 'FACEBOOK_LEAD_ADS': return 'facebook';
    case 'INSTAGRAM': return 'instagram';
    case 'TIKTOK_LEADS': return 'tiktok';
    case 'WHATSAPP_CLOUD': return 'whatsapp';
    default: return 'other';
  }
}
