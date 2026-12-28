'use client';

/**
 * Reports — team performance, lost-lead reasons, follow-up efficiency.
 */
import { useState } from 'react';
import { getT, type Locale } from '@/lib/i18n';
import { useApi } from '@/lib/useApi';
import { formatPct } from '@/lib/format';
import { PERIODS, type Period } from '@/lib/constants';
import { Card, ErrorState, Select, Skeleton, KpiCard } from '@/components/ui/primitives';
import { BarChart } from '@/components/ui/charts';

interface PerfData {
  leaderboard: Array<{ userId: string; fullName: string; leads: number; contacted: number; bookings: number; contracts: number; tasksDone: number; score: number }>;
}
interface LostData {
  items: Array<{ reason: string; count: number }>;
}
interface FollowUpData {
  dueTasks: number;
  doneTasks: number;
  completionRate: number;
  lateFollowUps: number;
}

export default function ReportsPage({ params }: { params: { locale: string } }) {
  const locale: Locale = params.locale === 'en' ? 'en' : 'ar';
  const t = getT(locale);
  const [period, setPeriod] = useState<Period>('month');

  const perf = useApi<PerfData>(`/reports/performance?period=${period}`);
  const lost = useApi<LostData>(`/reports/lost-reasons?period=${period}`);
  const followUp = useApi<FollowUpData>(`/reports/follow-up?period=${period}`);

  if (perf.error) return <ErrorState message={t('error.UNEXPECTED')} onRetry={perf.reload} />;

  const tabs = [
    { key: 'performance', label: t('reports.tab.performance') },
    { key: 'lost', label: t('reports.tab.lost') },
    { key: 'followup', label: t('reports.tab.followup') },
  ] as const;
  const [tab, setTab] = useState<(typeof tabs)[number]['key']>('performance');

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-ink">{t('reports.title')}</h1>
          <p className="mt-0.5 text-xs text-muted">{t('reports.subtitle')}</p>
        </div>
        <Select value={period} onChange={(e) => setPeriod(e.target.value as Period)} className="h-9 w-36 py-0 text-xs">
          {PERIODS.filter((p) => p !== 'custom').map((p) => (
            <option key={p} value={p}>{t(`period.${p}`)}</option>
          ))}
        </Select>
      </header>

      <div className="flex gap-1.5 overflow-x-auto">
        {tabs.map((x) => (
          <button
            key={x.key}
            onClick={() => setTab(x.key)}
            className={`h-9 shrink-0 rounded-lg px-4 text-xs font-medium transition-colors ${
              tab === x.key ? 'bg-primary text-white' : 'border border-line bg-card text-muted hover:text-ink'
            }`}
          >
            {x.label}
          </button>
        ))}
      </div>

      {tab === 'performance' ? (
        <Card title={t('reports.performance')}>
          {perf.loading || !perf.data ? (
            <div className="flex flex-col gap-3">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-12 rounded-lg" />)}</div>
          ) : perf.data.leaderboard.length === 0 ? (
            <p className="py-8 text-center text-xs text-muted">{t('common.noData')}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-sm">
                <thead>
                  <tr className="border-b border-line text-xs text-muted">
                    <th className="px-3 py-2.5 text-start font-medium">{t('leaderboard.name')}</th>
                    <th className="px-3 py-2.5 text-start font-medium">{t('leaderboard.leads')}</th>
                    <th className="px-3 py-2.5 text-start font-medium">{t('leaderboard.contacted')}</th>
                    <th className="px-3 py-2.5 text-start font-medium">{t('leaderboard.bookings')}</th>
                    <th className="px-3 py-2.5 text-start font-medium">{t('reports.contracts')}</th>
                    <th className="px-3 py-2.5 text-start font-medium">{t('leaderboard.score')}</th>
                  </tr>
                </thead>
                <tbody>
                  {perf.data.leaderboard.map((r) => (
                    <tr key={r.userId} className="border-b border-line/60">
                      <td className="px-3 py-3 font-medium text-ink">{r.fullName}</td>
                      <td className="px-3 py-3 tabular-nums">{r.leads}</td>
                      <td className="px-3 py-3 tabular-nums">{r.contacted}</td>
                      <td className="px-3 py-3 tabular-nums">{r.bookings}</td>
                      <td className="px-3 py-3 tabular-nums">{r.contracts}</td>
                      <td className="px-3 py-3 font-bold text-primary tabular-nums">{r.score}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : tab === 'lost' ? (
        <Card title={t('reports.lostTitle')}>
          {lost.loading ? (
            <div className="flex flex-col gap-3">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-6 rounded" />)}</div>
          ) : (
            <BarChart data={(lost.data?.items ?? []).map((i) => ({ label: i.reason, value: i.count, color: '#B91C1C' }))} />
          )}
        </Card>
      ) : (
        <div className="flex flex-col gap-4">
          {followUp.loading || !followUp.data ? (
            <div className="grid grid-cols-2 gap-4 md:grid-cols-4">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-24 rounded-xl" />)}</div>
          ) : (
            <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
              <KpiCard label={t('reports.dueTasks')} value={followUp.data.dueTasks} />
              <KpiCard label={t('reports.doneTasks')} value={followUp.data.doneTasks} />
              <KpiCard label={t('reports.completionRate')} value={formatPct(followUp.data.completionRate)} />
              <KpiCard label={t('reports.lateFollowUps')} value={followUp.data.lateFollowUps} />
            </div>
          )}
          <Card title={t('reports.followupNote')}>
            <p className="text-xs text-muted">{t('reports.followupExplain')}</p>
          </Card>
        </div>
      )}
    </div>
  );
}
