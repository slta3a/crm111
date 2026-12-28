'use client';

/**
 * Goals — targets per metric/period/user with live progress.
 */
import { useState } from 'react';
import { apiDelete, apiPost } from '@/lib/api';
import { getT, type Locale } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { useApi } from '@/lib/useApi';
import { formatNumber } from '@/lib/format';
import { GOAL_METRICS, GOAL_PERIODS } from '@/lib/constants';
import type { TeamUser } from '@/lib/types';
import { Button, Card, EmptyState, ErrorState, Field, Input, Select, Skeleton } from '@/components/ui/primitives';
import { ProgressBar } from '@/components/ui/charts';
import { Modal, useToast } from '@/components/ui/overlays';

interface GoalDto {
  id: string;
  userId: string | null;
  userName: string | null;
  metric: string;
  period: string;
  target: number;
  startDate: string;
  endDate?: string | null;
}

interface ProgressDto {
  goalId: string;
  userId: string | null;
  userName: string | null;
  metric: string;
  period: string;
  target: number;
  current: number;
  progressPct: number;
}

export default function GoalsPage({ params }: { params: { locale: string } }) {
  const locale: Locale = params.locale === 'en' ? 'en' : 'ar';
  const t = getT(locale);
  const toast = useToast();
  const { can } = useSession();

  const goals = useApi<{ items: GoalDto[] }>('/goals');
  const progress = useApi<ProgressDto[]>('/goals/progress');
  const team = useApi<{ items: TeamUser[] }>(can('team.view') ? '/users' : null);
  const [showCreate, setShowCreate] = useState(false);

  const remove = async (goal: GoalDto) => {
    try {
      await apiDelete(`/goals/${goal.id}`);
      toast.success(t('common.deleted'));
      goals.reload();
      progress.reload();
    } catch {
      toast.error(t('error.UNEXPECTED'));
    }
  };

  if (goals.error) return <ErrorState message={t('error.UNEXPECTED')} onRetry={goals.reload} />;

  const rows = progress.data ?? [];

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-ink">{t('goals.title')}</h1>
          <p className="mt-0.5 text-xs text-muted">{t('goals.subtitle')}</p>
        </div>
        {can('goals.manage') && <Button size="sm" onClick={() => setShowCreate(true)}>+ {t('goals.create')}</Button>}
      </header>

      {goals.loading ? (
        <div className="grid gap-3 md:grid-cols-2">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-28 rounded-xl" />)}</div>
      ) : rows.length === 0 ? (
        <Card><EmptyState title={t('goals.empty')} hint={t('goals.emptyHint')} /></Card>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {rows.map((g) => (
            <Card key={g.goalId}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-ink">
                    {t(`goals.metric.${g.metric}`)} · {t(`goals.period.${g.period}`)}
                  </h2>
                  <p className="mt-0.5 text-xs text-muted">{g.userName ?? t('goals.companyWide')}</p>
                </div>
                {can('goals.manage') && (
                  <Button variant="ghost" size="sm" onClick={() => void remove({ id: g.goalId } as GoalDto)}>✕</Button>
                )}
              </div>
              <div className="mt-3">
                <ProgressBar value={g.current} target={g.target} />
              </div>
              <p className="mt-2 text-[11px] text-muted tabular-nums">
                {formatNumber(g.current, locale)} / {formatNumber(g.target, locale)}
              </p>
            </Card>
          ))}
        </div>
      )}

      <CreateGoalModal
        open={showCreate}
        onClose={() => setShowCreate(false)}
        locale={locale}
        team={team.data?.items ?? []}
        onCreated={() => { goals.reload(); progress.reload(); }}
      />
    </div>
  );
}

function CreateGoalModal({ open, onClose, locale, team, onCreated }: { open: boolean; onClose: () => void; locale: Locale; team: TeamUser[]; onCreated: () => void }) {
  const t = getT(locale);
  const toast = useToast();
  const [form, setForm] = useState({ metric: 'CALLS', period: 'DAILY', target: '20', userId: '' });
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    if (!form.target) return;
    setLoading(true);
    try {
      await apiPost('/goals', {
        metric: form.metric,
        period: form.period,
        target: Number(form.target),
        startDate: new Date().toISOString().slice(0, 10),
        userId: form.userId || null,
      });
      toast.success(t('goals.created'));
      onCreated();
      onClose();
      setForm({ metric: 'CALLS', period: 'DAILY', target: '20', userId: '' });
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
      title={t('goals.create')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
          <Button onClick={() => void submit()} loading={loading}>{t('common.save')}</Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('goals.metricLabel')}>
          <Select value={form.metric} onChange={(e) => setForm((f) => ({ ...f, metric: e.target.value }))}>
            {GOAL_METRICS.map((m) => <option key={m} value={m}>{t(`goals.metric.${m}`)}</option>)}
          </Select>
        </Field>
        <Field label={t('goals.periodLabel')}>
          <Select value={form.period} onChange={(e) => setForm((f) => ({ ...f, period: e.target.value }))}>
            {GOAL_PERIODS.map((p) => <option key={p} value={p}>{t(`goals.period.${p}`)}</option>)}
          </Select>
        </Field>
        <Field label={t('goals.target')} required>
          <Input dir="ltr" inputMode="numeric" value={form.target} onChange={(e) => setForm((f) => ({ ...f, target: e.target.value.replace(/\D/g, '') }))} />
        </Field>
        <Field label={t('goals.employee')}>
          <Select value={form.userId} onChange={(e) => setForm((f) => ({ ...f, userId: e.target.value }))}>
            <option value="">{t('goals.companyWide')}</option>
            {team.filter((u) => u.status === 'ACTIVE' && u.role !== 'COMPANY_ADMIN').map((u) => (
              <option key={u.id} value={u.id}>{u.fullName}</option>
            ))}
          </Select>
        </Field>
      </div>
    </Modal>
  );
}
