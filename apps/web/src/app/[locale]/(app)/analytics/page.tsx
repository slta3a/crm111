'use client';

/**
 * Sentiment & source analytics — current vs previous period comparison plus
 * the AI call-analysis workspace (honest NOT_CONFIGURED state when no
 * provider is connected).
 */
import { useState } from 'react';
import { apiPost, errCode } from '@/lib/api';
import { getT, type Locale } from '@/lib/i18n';
import { useApi } from '@/lib/useApi';
import { formatPct } from '@/lib/format';
import { PERIODS, type Period } from '@/lib/constants';
import { Badge, Button, Card, ErrorState, KpiCard, Select, Skeleton, EmptyState } from '@/components/ui/primitives';
import { BarChart } from '@/components/ui/charts';

interface SourceRow {
  sourceId: string;
  nameAr: string;
  nameEn: string;
  leads: number;
  contacted: number;
  interested: number;
  notInterested: number;
  bookings: number;
  contracts: number;
  contactRate: number;
  conversionRate: number;
}

interface AiStatus {
  configured: boolean;
  provider: string;
  capabilities: string[];
  objectionsCatalog: string[];
}

interface CallRow {
  id: string;
  durationSec: number;
  outcome: string | null;
  occurredAt: string;
  lead?: { fullName: string } | null;
  transcription?: { text: string } | null;
}

interface AnalysisResult {
  status: 'DONE' | 'NOT_CONFIGURED' | 'FAILED';
  text?: string;
  message?: string;
  analysisId: string;
}

export default function AnalyticsPage({ params }: { params: { locale: string } }) {
  const locale: Locale = params.locale === 'en' ? 'en' : 'ar';
  const t = getT(locale);
  const [period, setPeriod] = useState<Period>('month');

  const sources = useApi<{ current: SourceRow[]; previous: SourceRow[] }>(`/reports/sources?period=${period}`);
  const aiStatus = useApi<AiStatus>('/ai/status');
  const calls = useApi<CallRow[]>('/ai/calls');

  const [analyzing, setAnalyzing] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<{ callId: string; kind: string; result: AnalysisResult } | null>(null);

  const analyze = async (callId: string, kind: string) => {
    setAnalyzing(callId + kind);
    try {
      const res = await apiPost<AnalysisResult>(`/ai/calls/${callId}/analyze`, { kind });
      setAnalysis({ callId, kind, result: res });
    } catch (err) {
      setAnalysis({
        callId,
        kind,
        result: { status: 'FAILED', analysisId: '', text: errCode(err) },
      });
    } finally {
      setAnalyzing(null);
    }
  };

  if (sources.error) return <ErrorState message={t('error.UNEXPECTED')} onRetry={sources.reload} />;

  const current = sources.data?.current ?? [];
  const previous = sources.data?.previous ?? [];
  const prevMap = new Map(previous.map((p) => [p.sourceId, p]));

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-ink">{t('analytics.title')}</h1>
          <p className="mt-0.5 text-xs text-muted">{t('analytics.subtitle')}</p>
        </div>
        <Select value={period} onChange={(e) => setPeriod(e.target.value as Period)} className="h-9 w-36 py-0 text-xs">
          {PERIODS.filter((p) => p !== 'custom').map((p) => (
            <option key={p} value={p}>{t(`period.${p}`)}</option>
          ))}
        </Select>
      </header>

      {sources.loading ? (
        <Skeleton className="h-64 rounded-xl" />
      ) : current.length === 0 ? (
        <Card><EmptyState title={t('common.noData')} hint={t('analytics.emptyHint')} /></Card>
      ) : (
        <>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card title={t('analytics.leadsBySource')}>
              <BarChart data={current.map((s) => ({ label: locale === 'ar' ? s.nameAr : s.nameEn, value: s.leads }))} />
            </Card>
            <Card title={t('analytics.conversionBySource')}>
              <BarChart data={current.map((s) => ({ label: locale === 'ar' ? s.nameAr : s.nameEn, value: Math.round(s.conversionRate * 10) / 10, color: '#1D4ED8' }))} suffix="%" />
            </Card>
          </div>

          <Card className="overflow-hidden" title={t('analytics.sourcesTable')}>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-sm">
                <thead>
                  <tr className="border-b border-line text-xs text-muted">
                    <th className="px-3 py-2.5 text-start font-medium">{t('leads.source')}</th>
                    <th className="px-3 py-2.5 text-start font-medium">{t('analytics.leads')}</th>
                    <th className="px-3 py-2.5 text-start font-medium">{t('analytics.prev')}</th>
                    <th className="px-3 py-2.5 text-start font-medium">{t('analytics.contactRate')}</th>
                    <th className="px-3 py-2.5 text-start font-medium">{t('analytics.interested')}</th>
                    <th className="px-3 py-2.5 text-start font-medium">{t('analytics.notInterested')}</th>
                    <th className="px-3 py-2.5 text-start font-medium">{t('analytics.conversion')}</th>
                    <th className="px-3 py-2.5 text-start font-medium">{t('kpi.bookings')}</th>
                  </tr>
                </thead>
                <tbody>
                  {current.map((s) => {
                    const prev = prevMap.get(s.sourceId);
                    const delta = prev && prev.leads > 0 ? Math.round(((s.leads - prev.leads) / prev.leads) * 100) : null;
                    return (
                      <tr key={s.sourceId} className="border-b border-line/60">
                        <td className="px-3 py-3 font-medium text-ink">{locale === 'ar' ? s.nameAr : s.nameEn}</td>
                        <td className="px-3 py-3 tabular-nums">{s.leads}</td>
                        <td className="px-3 py-3 tabular-nums text-muted">
                          {delta !== null ? (
                            <span className={delta >= 0 ? 'text-success' : 'text-danger'}>{delta >= 0 ? '+' : ''}{delta}%</span>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="px-3 py-3 tabular-nums">{formatPct(s.contactRate)}</td>
                        <td className="px-3 py-3 tabular-nums text-success">{s.interested}</td>
                        <td className="px-3 py-3 tabular-nums text-danger">{s.notInterested}</td>
                        <td className="px-3 py-3 font-semibold tabular-nums text-primary">{formatPct(s.conversionRate)}</td>
                        <td className="px-3 py-3 tabular-nums">{s.bookings + s.contracts}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}

      {/* ------------------------------ AI section ------------------------------ */}
      <Card title={t('analytics.aiTitle')} actions={aiStatus.data ? <Badge bg={aiStatus.data.configured ? '#ECFDF5' : '#F8FAFC'} text={aiStatus.data.configured ? '#047857' : '#475569'}>{aiStatus.data.configured ? t('analytics.aiActive') : t('analytics.aiInactive')}</Badge> : null}>
        {aiStatus.data && !aiStatus.data.configured && (
          <p className="mb-4 rounded-lg bg-[#FFFBEB] px-3 py-2 text-xs text-warning">{t('analytics.aiPending')}</p>
        )}
        {aiStatus.data?.configured && (
          <div className="mb-4 flex flex-wrap gap-1.5">
            {aiStatus.data.objectionsCatalog.map((o) => (
              <Badge key={o} bg="#F0FDFA" text="#0F766E">{o}</Badge>
            ))}
          </div>
        )}

        {(calls.data ?? []).length === 0 ? (
          <EmptyState title={t('analytics.noCalls')} hint={t('analytics.noCallsHint')} />
        ) : (
          <ul className="flex flex-col gap-2">
            {(calls.data ?? []).map((c) => (
              <li key={c.id} className="rounded-lg border border-line p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-ink">{c.lead?.fullName ?? '—'}</p>
                    <p className="text-[11px] text-muted tabular-nums">
                      {Math.floor(c.durationSec / 60)}′ · {new Date(c.occurredAt).toLocaleDateString(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB')}
                      {c.transcription ? ` · ${t('analytics.hasTranscript')}` : ''}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(['SUMMARY', 'SENTIMENT', 'OBJECTION', 'COACHING', 'NEXT_ACTION'] as const).map((kind) => (
                      <Button
                        key={kind}
                        variant="secondary"
                        size="sm"
                        loading={analyzing === c.id + kind}
                        onClick={() => void analyze(c.id, kind)}
                      >
                        {t(`analytics.kind.${kind}`)}
                      </Button>
                    ))}
                  </div>
                </div>
                {analysis?.callId === c.id && (
                  <div className={`mt-3 rounded-lg border p-3 text-xs ${analysis.result.status === 'DONE' ? 'border-success/30 bg-primary-soft' : 'border-warning/30 bg-[#FFFBEB]'}`}>
                    <p className="mb-1 font-semibold text-ink">{t(`analytics.kind.${analysis.kind}`)}</p>
                    {analysis.result.status === 'DONE' ? (
                      <p className="whitespace-pre-wrap text-ink">{analysis.result.text}</p>
                    ) : analysis.result.status === 'NOT_CONFIGURED' ? (
                      <p className="text-warning">{analysis.result.message ?? t('analytics.aiPending')}</p>
                    ) : (
                      <p className="text-danger">{t('error.UNEXPECTED')}</p>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
