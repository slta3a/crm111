'use client';

/**
 * Dashboard — role-scoped KPIs, funnel, sources, daily series and the team
 * leaderboard with period filters (today / yesterday / week / month / custom).
 */
import { useState } from 'react';
import { apiGet } from '@/lib/api';
import { getT, type Locale } from '@/lib/i18n';
import { useApi } from '@/lib/useApi';
import { formatNumber, formatPct } from '@/lib/format';
import { PERIODS, type Period } from '@/lib/constants';
import { Card, ErrorState, KpiCard, Select, Skeleton, EmptyState } from '@/components/ui/primitives';
import { DonutChart, FunnelChart, LineChart } from '@/components/ui/charts';
import { toDateInput } from '@/lib/format';

interface DashboardData {
  kpis: {
    totalLeads: number;
    newLeads: number;
    contactedLeads: number;
    qualifiedLeads: number;
    followUpsDue: number;
    overdueLeads: number;
    bookings: number;
    contracts: number;
    rejectedLeads: number;
    unqualifiedLeads: number;
    siteVisits: number;
    conversionRate: number;
    avgResponseMinutes: number | null;
  };
  funnel: Array<{ stage: string; count: number }>;
  sources: Array<{ sourceId: string; nameAr: string; nameEn: string; leads: number; contacted: number; interested: number; conversionRate: number }>;
  dailySeries: Array<{ date: string; count: number }>;
  leaderboard: Array<{ userId: string; fullName: string; role: string; leads: number; contacted: number; bookings: number; contracts: number; tasksDone: number; score: number }>;
}

export default function DashboardPage({ params }: { params: { locale: string } }) {
  const locale: Locale = params.locale === 'en' ? 'en' : 'ar';
  const t = getT(locale);
  const [period, setPeriod] = useState<Period>('today');
  const [from, setFrom] = useState(toDateInput(new Date(Date.now() - 6 * 86400000)));
  const [to, setTo] = useState(toDateInput(new Date()));

  const query =
    period === 'custom' ? `/reports/dashboard?period=custom&from=${from}&to=${to}` : `/reports/dashboard?period=${period}`;

  const { data, loading, error, reload } = useApi<DashboardData>(query);

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-ink">{t('dashboard.title')}</h1>
          <p className="mt-0.5 text-xs text-muted">{t('dashboard.subtitle')}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {period === 'custom' && (
            <>
              <input
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                className="h-9 rounded-lg border border-line bg-card px-2 text-xs text-ink"
                aria-label="from"
              />
              <span className="text-xs text-muted">→</span>
              <input
                type="date"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                className="h-9 rounded-lg border border-line bg-card px-2 text-xs text-ink"
                aria-label="to"
              />
            </>
          )}
          <Select
            value={period}
            onChange={(e) => setPeriod(e.target.value as Period)}
            className="h-9 w-36 py-0 text-xs"
            aria-label={t('dashboard.period')}
          >
            {PERIODS.map((p) => (
              <option key={p} value={p}>
                {t(`period.${p}`)}
              </option>
            ))}
          </Select>
        </div>
      </header>

      {error ? (
        <ErrorState message={t(`error.${error}`) !== `error.${error}` ? t(`error.${error}`) : t('error.UNEXPECTED')} onRetry={reload} />
      ) : loading || !data ? (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-28 rounded-xl" />
          ))}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
            <KpiCard label={t('kpi.totalLeads')} value={formatNumber(data.kpis.totalLeads, locale)} />
            <KpiCard label={t('kpi.newLeads')} value={formatNumber(data.kpis.newLeads, locale)} />
            <KpiCard label={t('kpi.contacted')} value={formatNumber(data.kpis.contactedLeads, locale)} />
            <KpiCard label={t('kpi.qualified')} value={formatNumber(data.kpis.qualifiedLeads, locale)} />
            <KpiCard label={t('kpi.followUpsDue')} value={formatNumber(data.kpis.followUpsDue, locale)} />
            <KpiCard label={t('kpi.overdue')} value={formatNumber(data.kpis.overdueLeads, locale)} hint={t('kpi.overdueHint')} />
            <KpiCard label={t('kpi.bookings')} value={formatNumber(data.kpis.bookings, locale)} />
            <KpiCard label={t('kpi.contracts')} value={formatNumber(data.kpis.contracts, locale)} />
            <KpiCard label={t('kpi.rejected')} value={formatNumber(data.kpis.rejectedLeads, locale)} />
            <KpiCard label={t('kpi.siteVisits')} value={formatNumber(data.kpis.siteVisits, locale)} />
            <KpiCard label={t('kpi.conversionRate')} value={formatPct(data.kpis.conversionRate)} />
            <KpiCard
              label={t('kpi.avgResponse')}
              value={data.kpis.avgResponseMinutes !== null ? `${data.kpis.avgResponseMinutes}′` : '—'}
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card title={t('dashboard.funnel')}>
              <FunnelChart
                data={data.funnel.map((f) => ({ label: t(`funnel.${f.stage}`), count: f.count }))}
              />
            </Card>
            <Card title={t('dashboard.daily')}>
              <LineChart data={data.dailySeries.map((d) => ({ date: d.date.slice(5), value: d.count }))} />
            </Card>
            <Card title={t('dashboard.sources')}>
              <DonutChart
                data={data.sources
                  .filter((s) => s.leads > 0)
                  .map((s) => ({ label: locale === 'ar' ? s.nameAr : s.nameEn, value: s.leads }))}
              />
            </Card>
            <Card title={t('dashboard.leaderboard')}>
              {data.leaderboard.length === 0 ? (
                <EmptyState title={t('common.noData')} />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-line text-xs text-muted">
                        <th className="px-2 py-2 text-start font-medium">#</th>
                        <th className="px-2 py-2 text-start font-medium">{t('leaderboard.name')}</th>
                        <th className="px-2 py-2 text-start font-medium">{t('leaderboard.leads')}</th>
                        <th className="px-2 py-2 text-start font-medium">{t('leaderboard.contacted')}</th>
                        <th className="px-2 py-2 text-start font-medium">{t('leaderboard.bookings')}</th>
                        <th className="px-2 py-2 text-start font-medium">{t('leaderboard.score')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.leaderboard.map((row, i) => (
                        <tr key={row.userId} className="border-b border-line/60">
                          <td className="px-2 py-2.5 text-muted tabular-nums">{i + 1}</td>
                          <td className="px-2 py-2.5 font-medium text-ink">{row.fullName}</td>
                          <td className="px-2 py-2.5 tabular-nums">{formatNumber(row.leads, locale)}</td>
                          <td className="px-2 py-2.5 tabular-nums">{formatNumber(row.contacted, locale)}</td>
                          <td className="px-2 py-2.5 tabular-nums">{formatNumber(row.bookings, locale)}</td>
                          <td className="px-2 py-2.5 font-bold text-primary tabular-nums">{formatNumber(row.score, locale)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
