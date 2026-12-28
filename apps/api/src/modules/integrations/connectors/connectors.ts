/**
 * Advertising platform connectors.
 *
 * SECURITY & HONESTY MODEL:
 *  - Credentials are stored per tenant, AES-256-GCM encrypted, and never
 *    returned to any client.
 *  - A connector only leaves PENDING_CONFIGURATION when BOTH hold:
 *      (a) the tenant provided credentials, AND
 *      (b) the platform owner approved the connection (Owner Console).
 *  - testConnection() performs a REAL API call to the provider. When it
 *    cannot succeed (no credentials / network error) the integration moves
 *    to ERROR with the recorded reason — we never fabricate a "connected"
 *    state or fake imported leads.
 */

export interface ConnectorCredentials {
  [key: string]: unknown;
}

import { createHmac, timingSafeEqual } from 'node:crypto';

function hmacSha256Hex(secret: string, body: string | Buffer): string {
  return createHmac('sha256', secret).update(body).digest('hex');
}

function safeEqualHex(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

export interface ConnectorResult<T = unknown> {
  ok: boolean;
  status: 'CONNECTED' | 'ERROR' | 'PENDING_CONFIGURATION';
  error?: string;
  data?: T;
}

export interface IntegrationConnector {
  readonly provider:
    | 'META_MARKETING' | 'FACEBOOK_LEAD_ADS' | 'INSTAGRAM'
    | 'TIKTOK_LEADS' | 'WHATSAPP_CLOUD' | 'WHATSAPP_USER' | 'TELEPHONY';

  /** Live test against the provider API. */
  testConnection(credentials: ConnectorCredentials): Promise<ConnectorResult>;
  /** Fetch new leads (only called for CONNECTED integrations). */
  fetchLeads(credentials: ConnectorCredentials): Promise<ConnectorResult<ExternalLead[]>>;
  /** Verify a webhook signature for this provider. */
  verifyWebhookSignature(rawBody: string | Buffer, headers: Record<string, string>, secret: string): boolean;
}

export interface ExternalLead {
  fullName: string;
  phone: string;
  email?: string;
  externalId?: string;
  campaignRef?: string;
  extra?: Record<string, unknown>;
}

abstract class HttpConnector {
  protected async safeFetch(url: string, init: RequestInit, timeoutMs = 10_000): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, { ...init, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  }
}

/** Meta Marketing API / Facebook Lead Ads / Instagram share the Graph API. */
export class MetaConnector extends HttpConnector implements IntegrationConnector {
  readonly provider = 'FACEBOOK_LEAD_ADS' as const;

  async testConnection(credentials: ConnectorCredentials): Promise<ConnectorResult> {
    const accessToken = credentials.accessToken as string | undefined;
    const pageId = credentials.pageId as string | undefined;
    if (!accessToken || !pageId) {
      return { ok: false, status: 'PENDING_CONFIGURATION', error: 'missing accessToken/pageId' };
    }
    try {
      const res = await this.safeFetch(
        `https://graph.facebook.com/v19.0/${pageId}?fields=name&access_token=${encodeURIComponent(accessToken)}`,
        { method: 'GET' },
      );
      if (!res.ok) return { ok: false, status: 'ERROR', error: `Graph API ${res.status}` };
      return { ok: true, status: 'CONNECTED' };
    } catch (err) {
      return { ok: false, status: 'ERROR', error: err instanceof Error ? err.message : 'network error' };
    }
  }

  async fetchLeads(credentials: ConnectorCredentials): Promise<ConnectorResult<ExternalLead[]>> {
    const accessToken = credentials.accessToken as string | undefined;
    const formId = credentials.formId as string | undefined;
    if (!accessToken || !formId) {
      return { ok: false, status: 'PENDING_CONFIGURATION', error: 'missing accessToken/formId' };
    }
    try {
      const res = await this.safeFetch(
        `https://graph.facebook.com/v19.0/${formId}/leads?access_token=${encodeURIComponent(accessToken)}`,
        { method: 'GET' },
      );
      if (!res.ok) return { ok: false, status: 'ERROR', error: `Graph API ${res.status}` };
      const body = (await res.json()) as { data?: Array<{ id: string; field_data?: Array<{ name: string; values: string[] }> }> };
      const leads = (body.data ?? []).map((raw) => {
        const field = (name: string) =>
          raw.field_data?.find((f) => f.name.toLowerCase().includes(name))?.values?.[0];
        return {
          externalId: raw.id,
          fullName: field('name') ?? field('full_name') ?? 'Meta lead',
          phone: field('phone') ?? field('phone_number') ?? '',
          email: field('email'),
        };
      });
      return { ok: true, status: 'CONNECTED', data: leads };
    } catch (err) {
      return { ok: false, status: 'ERROR', error: err instanceof Error ? err.message : 'network error' };
    }
  }

  /** X-Hub-Signature-256: sha256=HMAC(body, appSecret). */
  verifyWebhookSignature(rawBody: string | Buffer, headers: Record<string, string>, secret: string): boolean {
    const header = headers['x-hub-signature-256'] ?? '';
    if (!header.startsWith('sha256=')) return false;
    const expected = 'sha256=' + hmacSha256Hex(secret, rawBody);
    return safeEqualHex(expected, header);
  }
}

/** TikTok Lead Generation. */
export class TikTokConnector extends HttpConnector implements IntegrationConnector {
  readonly provider = 'TIKTOK_LEADS' as const;

  async testConnection(credentials: ConnectorCredentials): Promise<ConnectorResult> {
    const accessToken = credentials.accessToken as string | undefined;
    if (!accessToken) return { ok: false, status: 'PENDING_CONFIGURATION', error: 'missing accessToken' };
    try {
      const res = await this.safeFetch('https://business-api.tiktok.com/open_api/v1.3/user/info/', {
        method: 'GET',
        headers: { 'Access-Token': accessToken },
      });
      if (!res.ok) return { ok: false, status: 'ERROR', error: `TikTok API ${res.status}` };
      return { ok: true, status: 'CONNECTED' };
    } catch (err) {
      return { ok: false, status: 'ERROR', error: err instanceof Error ? err.message : 'network error' };
    }
  }

  async fetchLeads(): Promise<ConnectorResult<ExternalLead[]>> {
    // Lead pull requires the form/listing ids configured per campaign; the
    // webhook flow (see WebhookController) is the primary ingestion path.
    return { ok: false, status: 'PENDING_CONFIGURATION', error: 'lead pull not configured — use webhooks' };
  }

  verifyWebhookSignature(rawBody: string | Buffer, headers: Record<string, string>, secret: string): boolean {
    const signature = headers['x-tiktok-signature'] ?? '';
    if (!signature) return false;
    const expected = hmacSha256Hex(secret, rawBody);
    return safeEqualHex(expected, signature);
  }
}

/**
 * WhatsApp Cloud API — official Meta product ONLY.
 * No unofficial bulk-messaging methods are implemented, ever. Sending is
 * additionally gated on: approved template ids, customer consent records,
 * the 24-hour messaging window and rate limits (see AutomationService).
 */
export class WhatsAppCloudConnector extends HttpConnector implements IntegrationConnector {
  readonly provider = 'WHATSAPP_CLOUD' as const;

  async testConnection(credentials: ConnectorCredentials): Promise<ConnectorResult> {
    const accessToken = credentials.accessToken as string | undefined;
    const phoneNumberId = credentials.phoneNumberId as string | undefined;
    if (!accessToken || !phoneNumberId) {
      return { ok: false, status: 'PENDING_CONFIGURATION', error: 'missing accessToken/phoneNumberId' };
    }
    try {
      const res = await this.safeFetch(`https://graph.facebook.com/v19.0/${phoneNumberId}`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!res.ok) return { ok: false, status: 'ERROR', error: `WhatsApp API ${res.status}` };
      return { ok: true, status: 'CONNECTED' };
    } catch (err) {
      return { ok: false, status: 'ERROR', error: err instanceof Error ? err.message : 'network error' };
    }
  }

  async fetchLeads(): Promise<ConnectorResult<ExternalLead[]>> {
    // WhatsApp leads arrive via webhooks (messages), never by polling.
    return { ok: false, status: 'PENDING_CONFIGURATION', error: 'webhook-only integration' };
  }

  verifyWebhookSignature(rawBody: string | Buffer, headers: Record<string, string>, secret: string): boolean {
    const header = headers['x-hub-signature-256'] ?? '';
    if (!header.startsWith('sha256=')) return false;
    const expected = 'sha256=' + hmacSha256Hex(secret, rawBody);
    return safeEqualHex(expected, header);
  }
}

export const CONNECTORS: Record<string, IntegrationConnector> = {
  META_MARKETING: new MetaConnector(),
  FACEBOOK_LEAD_ADS: new MetaConnector(),
  INSTAGRAM: new MetaConnector(),
  TIKTOK_LEADS: new TikTokConnector(),
  WHATSAPP_CLOUD: new WhatsAppCloudConnector(),
  WHATSAPP_USER: new WhatsAppCloudConnector(),
};
