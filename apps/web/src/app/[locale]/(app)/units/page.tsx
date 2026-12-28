'use client';

/**
 * Units — global inventory table with the package quota meter.
 */
import { useState } from 'react';
import { getT, type Locale } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { useApi } from '@/lib/useApi';
import { egp, formatNumber } from '@/lib/format';
import { UNIT_STATUSES, UNIT_STATUS_COLORS, type UnitStatus } from '@/lib/constants';
import type { Paginated, ProjectDto, UnitDto } from '@/lib/types';
import { Card, ErrorState, KpiCard, Select, StatusBadge } from '@/components/ui/primitives';
import { DataTable, type Column } from '@/components/ui/table';

export default function UnitsPage({ params }: { params: { locale: string } }) {
  const locale: Locale = params.locale === 'en' ? 'en' : 'ar';
  const t = getT(locale);
  const { can } = useSession();
  const [status, setStatus] = useState<UnitStatus | ''>('');
  const [projectId, setProjectId] = useState('');

  const path = `/units?pageSize=50${status ? `&status=${status}` : ''}${projectId ? `&projectId=${projectId}` : ''}`;
  const { data, loading, error, reload } = useApi<Paginated<UnitDto> & { usage: { used: number; limit: number; unlimited: boolean; remaining: number | null } }>(path);
  const projects = useApi<{ items: ProjectDto[] }>('/projects');

  if (error) return <ErrorState message={t('error.UNEXPECTED')} onRetry={reload} />;

  const columns: Column<UnitDto>[] = [
    { key: 'code', label: t('units.code'), render: (u) => <span className="font-medium text-ink">{u.code}</span> },
    { key: 'projectName', label: t('nav.projects'), hideOnMobile: true, render: (u) => <span className="text-muted">{u.projectName ?? '—'}</span> },
    { key: 'type', label: t('units.type'), hideOnMobile: true, render: (u) => t(`unitType.${u.type}`) },
    { key: 'areaSqm', label: t('units.area'), hideOnMobile: true, render: (u) => <span className="tabular-nums">{u.areaSqm ? `${u.areaSqm} m²` : '—'}</span> },
    { key: 'bedrooms', label: t('units.beds'), hideOnMobile: true, render: (u) => <span className="tabular-nums">{u.bedrooms ?? '—'}</span> },
    { key: 'priceEgp', label: t('units.price'), render: (u) => <span className="font-semibold tabular-nums text-primary">{egp(u.priceEgp, locale)}</span> },
    { key: 'status', label: t('units.status'), render: (u) => <StatusBadge label={t(`unitStatus.${u.status}`)} palette={UNIT_STATUS_COLORS[u.status]} /> },
  ];

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-ink">{t('units.title')}</h1>
          <p className="mt-0.5 text-xs text-muted">{t('units.subtitle')}</p>
        </div>
        <div className="flex gap-2">
          <Select value={projectId} onChange={(e) => setProjectId(e.target.value)} className="h-9 w-40 py-0 text-xs">
            <option value="">{t('leads.allProjects')}</option>
            {(projects.data?.items ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
          <Select value={status} onChange={(e) => setStatus(e.target.value as UnitStatus | '')} className="h-9 w-36 py-0 text-xs">
            <option value="">{t('leads.allStatuses')}</option>
            {UNIT_STATUSES.map((s) => <option key={s} value={s}>{t(`unitStatus.${s}`)}</option>)}
          </Select>
        </div>
      </header>

      {data && (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          <KpiCard label={t('units.usedQuota')} value={formatNumber(data.usage.used, locale)} />
          <KpiCard label={t('units.planQuota')} value={data.usage.unlimited ? t('units.unlimited') : formatNumber(data.usage.limit, locale)} />
          <KpiCard label={t('units.remaining')} value={data.usage.unlimited ? t('units.unlimited') : formatNumber(data.usage.remaining ?? 0, locale)} />
          <KpiCard label={t('units.shown')} value={formatNumber(data.items.length, locale)} hint={t('units.filtered')} />
        </div>
      )}

      <Card className="overflow-hidden">
        <DataTable
          columns={columns}
          rows={data?.items ?? []}
          rowKey={(u) => u.id}
          loading={loading}
          empty={{ title: t('units.empty') }}
          page={data?.page}
          pageCount={data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : undefined}
          onPage={() => undefined}
        />
      </Card>
    </div>
  );
}
