'use client';

/**
 * Audit log — hierarchy-scoped activity trail with tamper verification.
 */
import { useState } from 'react';
import { getT, type Locale } from '@/lib/i18n';
import { useApi } from '@/lib/useApi';
import { formatDateTime } from '@/lib/format';
import { Badge, Button, Card, ErrorState, Select, Skeleton } from '@/components/ui/primitives';
import { DataTable, type Column } from '@/components/ui/table';
import { useToast } from '@/components/ui/overlays';
import type { AuditRow } from '@/lib/types';

const ACTION_COLORS: Record<string, { bg: string; text: string }> = {
  created: { bg: '#EFF6FF', text: '#1D4ED8' },
  updated: { bg: '#F8FAFC', text: '#64748B' },
  deleted: { bg: '#FEF2F2', text: '#B91C1C' },
};

export default function AuditPage({ params }: { params: { locale: string } }) {
  const locale: Locale = params.locale === 'en' ? 'en' : 'ar';
  const t = getT(locale);
  const toast = useToast();
  const [entity, setEntity] = useState('');
  const [page, setPage] = useState(1);

  const path = `/audit?page=${page}&pageSize=30${entity ? `&entity=${entity}` : ''}`;
  const { data, loading, error, reload } = useApi<{ items: AuditRow[]; total: number; page: number; pageSize: number }>(path);

  const verify = async () => {
    try {
      const res = await import('@/lib/api').then((m) => m.apiGet<{ checked: number; valid: boolean }>('/audit/verify'));
      if (res.valid) toast.success(`${t('audit.chainValid')} (${res.checked})`);
      else toast.error(t('audit.chainInvalid'));
    } catch {
      toast.error(t('error.UNEXPECTED'));
    }
  };

  if (error) return <ErrorState message={t('error.UNEXPECTED')} onRetry={reload} />;

  const verb = (action: string) => {
    const [entityKey, verbKey] = action.split('.');
    const verbLabel = t(`audit.verb.${verbKey}`) !== `audit.verb.${verbKey}` ? t(`audit.verb.${verbKey}`) : verbKey;
    const entityLabel = t(`nav.${entityKey}`) !== `nav.${entityKey}` ? t(`nav.${entityKey}`) : entityKey;
    return `${verbLabel} — ${entityLabel}`;
  };

  const columns: Column<AuditRow>[] = [
    {
      key: 'action',
      label: t('audit.action'),
      render: (r) => {
        const verbKey = r.action.split('.')[1] ?? '';
        const palette = ACTION_COLORS[verbKey] ?? { bg: '#F8FAFC', text: '#475569' };
        return <Badge bg={palette.bg} text={palette.text}>{verb(r.action)}</Badge>;
      },
    },
    { key: 'entityId', label: t('audit.entity'), hideOnMobile: true, render: (r) => <span className="font-mono text-[11px] text-muted" dir="ltr">{r.entityId?.slice(0, 10) ?? '—'}</span> },
    {
      key: 'after',
      label: t('audit.change'),
      hideOnMobile: true,
      render: (r) => (
        <span className="line-clamp-1 max-w-56 font-mono text-[11px] text-muted" dir="ltr">
          {r.after ? JSON.stringify(r.after).slice(0, 60) : r.before ? `− ${JSON.stringify(r.before).slice(0, 56)}` : '—'}
        </span>
      ),
    },
    { key: 'ip', label: 'IP', hideOnMobile: true, render: (r) => <span className="font-mono text-[11px] text-muted" dir="ltr">{r.ip ?? '—'}</span> },
    { key: 'createdAt', label: t('audit.when'), render: (r) => <span className="text-xs text-muted tabular-nums">{formatDateTime(r.createdAt, locale)}</span> },
  ];

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-ink">{t('audit.title')}</h1>
          <p className="mt-0.5 text-xs text-muted">{t('audit.subtitle')}</p>
        </div>
        <div className="flex items-center gap-2">
          <Select value={entity} onChange={(e) => { setEntity(e.target.value); setPage(1); }} className="h-9 w-36 py-0 text-xs">
            <option value="">{t('audit.allEntities')}</option>
            {['lead', 'task', 'unit', 'project', 'user', 'tenant', 'payment', 'deal', 'automation_rule', 'goal', 'campaign'].map((e) => (
              <option key={e} value={e}>{e}</option>
            ))}
          </Select>
          <Button variant="secondary" size="sm" onClick={() => void verify()}>{t('audit.verify')}</Button>
        </div>
      </header>

      {loading && !data ? (
        <Card><div className="flex flex-col gap-3">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-10 rounded" />)}</div></Card>
      ) : (
        <Card className="overflow-hidden">
          <DataTable
            columns={columns}
            rows={data?.items ?? []}
            rowKey={(r) => r.id}
            loading={loading}
            empty={{ title: t('common.noData') }}
            page={data?.page}
            pageCount={data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : undefined}
            onPage={setPage}
          />
        </Card>
      )}
    </div>
  );
}
