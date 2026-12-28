'use client';

/**
 * Campaigns + advertising integrations — campaign performance table and the
 * provider connectors (Meta / TikTok / WhatsApp) with their honest
 * pending-configuration states (activation requires owner approval).
 */
import { useState } from 'react';
import { apiDelete, apiPost, errCode } from '@/lib/api';
import { getT, type Locale } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { useApi } from '@/lib/useApi';
import { formatPct } from '@/lib/format';
import { INTEGRATION_PROVIDERS, type IntegrationProvider } from '@/lib/constants';
import { Badge, Button, Card, ErrorState, Field, Input, Select, StatusBadge } from '@/components/ui/primitives';
import { ConfirmDialog, Modal, useToast } from '@/components/ui/overlays';
import { DataTable, type Column } from '@/components/ui/table';

interface CampaignDto {
  id: string;
  name: string;
  status: string;
  sourceKey: string;
  sourceName: string;
  externalRef?: string | null;
  leadsTotal: number;
  leadsInPeriod: number;
  bookings: number;
  rejected: number;
  conversionRate: number;
}

interface IntegrationDto {
  id: string;
  provider: IntegrationProvider;
  status: 'PENDING_CONFIGURATION' | 'CONNECTED' | 'ERROR' | 'DISABLED';
  ownerApproved: boolean;
  lastError?: string | null;
  connectedAt?: string | null;
  hint?: string | null;
}

const INTEGRATION_STATUS_COLORS: Record<string, { bg: string; text: string }> = {
  PENDING_CONFIGURATION: { bg: '#FFFBEB', text: '#B45309' },
  CONNECTED: { bg: '#ECFDF5', text: '#047857' },
  ERROR: { bg: '#FEF2F2', text: '#B91C1C' },
  DISABLED: { bg: '#F8FAFC', text: '#64748B' },
};

export default function CampaignsPage({ params }: { params: { locale: string } }) {
  const locale: Locale = params.locale === 'en' ? 'en' : 'ar';
  const t = getT(locale);
  const toast = useToast();
  const { can } = useSession();

  const campaigns = useApi<{ items: CampaignDto[] }>('/campaigns');
  const integrations = useApi<{ items: IntegrationDto[] }>('/integrations');

  const [tab, setTab] = useState<'campaigns' | 'integrations'>('campaigns');
  const [showCreate, setShowCreate] = useState(false);
  const [deleting, setDeleting] = useState<CampaignDto | null>(null);
  const [connecting, setConnecting] = useState<IntegrationProvider | null>(null);

  const sync = async (provider: string) => {
    try {
      const res = await apiPost<{ imported: number }>(`/integrations/${provider}/sync`);
      toast.success(`${t('integrations.syncDone')}: ${res.imported}`);
      campaigns.reload();
    } catch (err) {
      const code = errCode(err);
      toast.error(code === 'NOT_CONNECTED' ? t('integrations.notConnected') : t('error.UNEXPECTED'));
    }
  };

  const campaignColumns: Column<CampaignDto>[] = [
    { key: 'name', label: t('campaigns.name'), render: (c) => <span className="font-medium text-ink">{c.name}</span> },
    { key: 'sourceName', label: t('leads.source'), render: (c) => <span className="text-muted">{c.sourceName}</span> },
    { key: 'leadsTotal', label: t('campaigns.leads'), render: (c) => <span className="tabular-nums">{c.leadsTotal}</span> },
    { key: 'bookings', label: t('kpi.bookings'), hideOnMobile: true, render: (c) => <span className="tabular-nums">{c.bookings}</span> },
    { key: 'rejected', label: t('kpi.rejected'), hideOnMobile: true, render: (c) => <span className="tabular-nums">{c.rejected}</span> },
    { key: 'conversionRate', label: t('campaigns.conversion'), render: (c) => <span className="font-semibold tabular-nums text-primary">{formatPct(c.conversionRate)}</span> },
    ...(can('campaigns.manage')
      ? [{
          key: 'actions',
          label: '',
          render: (c: CampaignDto) => <Button variant="ghost" size="sm" onClick={() => setDeleting(c)}>✕</Button>,
        } as Column<CampaignDto>]
      : []),
  ];

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-ink">{t('campaigns.title')}</h1>
          <p className="mt-0.5 text-xs text-muted">{t('campaigns.subtitle')}</p>
        </div>
        {can('campaigns.manage') && tab === 'campaigns' && (
          <Button size="sm" onClick={() => setShowCreate(true)}>+ {t('campaigns.create')}</Button>
        )}
      </header>

      <div className="flex gap-1.5">
        {(['campaigns', 'integrations'] as const).map((x) => (
          <button
            key={x}
            onClick={() => setTab(x)}
            className={`h-9 rounded-lg px-4 text-xs font-medium transition-colors ${
              tab === x ? 'bg-primary text-white' : 'border border-line bg-card text-muted hover:text-ink'
            }`}
          >
            {t(`campaigns.tab.${x}`)}
          </button>
        ))}
      </div>

      {tab === 'campaigns' ? (
        campaigns.error ? (
          <ErrorState message={t('error.UNEXPECTED')} onRetry={campaigns.reload} />
        ) : (
          <Card className="overflow-hidden">
            <DataTable
              columns={campaignColumns}
              rows={campaigns.data?.items ?? []}
              rowKey={(c) => c.id}
              loading={campaigns.loading}
              empty={{ title: t('campaigns.empty'), hint: t('campaigns.emptyHint') }}
            />
          </Card>
        )
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {INTEGRATION_PROVIDERS.map((provider) => {
            const row = integrations.data?.items.find((i) => i.provider === provider);
            const status = row?.status ?? 'PENDING_CONFIGURATION';
            return (
              <Card key={provider} className="flex flex-col">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold text-ink">{t(`integrations.provider.${provider}`)}</h2>
                    <p className="mt-0.5 text-xs text-muted">{t(`integrations.desc.${provider}`)}</p>
                  </div>
                  <StatusBadge label={t(`integrations.status.${status}`)} palette={INTEGRATION_STATUS_COLORS[status]} />
                </div>

                {row?.ownerApproved === false && status === 'PENDING_CONFIGURATION' && row?.hint && (
                  <p className="mt-3 rounded-lg bg-[#FFFBEB] px-3 py-2 text-[11px] text-warning">{t('integrations.awaitingOwner')}</p>
                )}
                {status === 'ERROR' && row?.lastError && (
                  <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-[11px] text-danger" dir="ltr">{row.lastError}</p>
                )}
                {status === 'CONNECTED' && (
                  <p className="mt-3 text-[11px] text-success">✓ {t('integrations.webhookActive')}</p>
                )}

                <div className="mt-4 flex flex-wrap gap-2">
                  {can('integrations.manage') && (
                    <>
                      <Button size="sm" variant="secondary" onClick={() => setConnecting(provider)}>
                        {row?.hint ? t('integrations.reconnect') : t('integrations.connect')}
                      </Button>
                      {status === 'CONNECTED' && (
                        <Button size="sm" onClick={() => void sync(provider)}>{t('integrations.sync')}</Button>
                      )}
                    </>
                  )}
                  {status === 'CONNECTED' && !can('integrations.manage') && (
                    <Badge bg="#ECFDF5" text="#047857">{t('integrations.connectedHint')}</Badge>
                  )}
                </div>
              </Card>
            );
          })}
          <p className="col-span-full text-center text-[11px] text-muted">{t('integrations.approvalNote')}</p>
        </div>
      )}

      <CreateCampaignModal open={showCreate} onClose={() => setShowCreate(false)} locale={locale} onCreated={campaigns.reload} />
      <ConnectModal provider={connecting} onClose={() => setConnecting(null)} locale={locale} onSaved={integrations.reload} />

      <ConfirmDialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        onConfirm={async () => {
          if (deleting) {
            try {
              await apiDelete(`/campaigns/${deleting.id}`);
              toast.success(t('common.deleted'));
              campaigns.reload();
            } catch {
              toast.error(t('error.UNEXPECTED'));
            }
            setDeleting(null);
          }
        }}
        title={t('campaigns.deleteTitle')}
        message={t('campaigns.deleteConfirm')}
        confirmLabel={t('common.delete')}
        cancelLabel={t('common.cancel')}
        danger
      />
    </div>
  );
}

function CreateCampaignModal({ open, onClose, locale, onCreated }: { open: boolean; onClose: () => void; locale: Locale; onCreated: () => void }) {
  const t = getT(locale);
  const toast = useToast();
  const { data: sources } = useApi<{ items: Array<{ id: string; key: string; nameAr: string; nameEn: string }> }>(open ? '/leads/sources' : null);
  const [name, setName] = useState('');
  const [sourceId, setSourceId] = useState('');
  const [externalRef, setExternalRef] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    if (!name || !sourceId) {
      toast.error(t('pipeline.fillRequired'));
      return;
    }
    setLoading(true);
    try {
      await apiPost('/campaigns', { name, sourceId, externalRef: externalRef || null });
      toast.success(t('common.saved'));
      onCreated();
      onClose();
    } catch {
      toast.error(t('error.UNEXPECTED'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('campaigns.create')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
          <Button onClick={() => void submit()} loading={loading}>{t('common.save')}</Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label={t('campaigns.name')} required><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label={t('leads.source')} required>
          <Select value={sourceId} onChange={(e) => setSourceId(e.target.value)}>
            <option value="">—</option>
            {(sources?.items ?? []).map((s) => (
              <option key={s.id} value={s.id}>{locale === 'ar' ? s.nameAr : s.nameEn}</option>
            ))}
          </Select>
        </Field>
        <Field label={t('campaigns.externalRef')}><Input dir="ltr" value={externalRef} onChange={(e) => setExternalRef(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

function ConnectModal({ provider, onClose, locale, onSaved }: { provider: IntegrationProvider | null; onClose: () => void; locale: Locale; onSaved: () => void }) {
  const t = getT(locale);
  const toast = useToast();
  const [accessToken, setAccessToken] = useState('');
  const [pageId, setPageId] = useState('');
  const [formId, setFormId] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    if (!provider) return;
    if (!accessToken || !pageId) {
      toast.error(t('pipeline.fillRequired'));
      return;
    }
    setLoading(true);
    try {
      await apiPost(`/integrations/${provider}/connect`, {
        credentials: { accessToken, pageId, ...(formId ? { formId } : {}) },
      });
      toast.success(t('integrations.connectSaved'));
      onSaved();
      onClose();
      setAccessToken('');
      setPageId('');
      setFormId('');
    } catch {
      toast.error(t('error.UNEXPECTED'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      open={provider !== null}
      onClose={onClose}
      title={`${t('integrations.connect')} — ${provider ? t(`integrations.provider.${provider}`) : ''}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
          <Button onClick={() => void submit()} loading={loading}>{t('common.save')}</Button>
        </>
      }
    >
      <p className="mb-3 rounded-lg bg-primary-soft px-3 py-2 text-[11px] text-primary">{t('integrations.securityNote')}</p>
      <div className="flex flex-col gap-3">
        <Field label="Access Token" required><Input dir="ltr" type="password" value={accessToken} onChange={(e) => setAccessToken(e.target.value)} /></Field>
        <Field label={t('integrations.pageId')} required><Input dir="ltr" value={pageId} onChange={(e) => setPageId(e.target.value)} /></Field>
        <Field label={t('integrations.formId')}><Input dir="ltr" value={formId} onChange={(e) => setFormId(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}
