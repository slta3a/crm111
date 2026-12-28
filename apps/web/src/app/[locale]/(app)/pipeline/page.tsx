'use client';

/**
 * Sales pipeline — drag-free kanban with stage menus (works on touch too),
 * deal creation, stage moves, value summary.
 */
import { useState } from 'react';
import { apiDelete, apiPost, errCode } from '@/lib/api';
import { getT, type Locale } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { useApi } from '@/lib/useApi';
import { egp, formatDate } from '@/lib/format';
import { DEAL_STAGES, DEAL_STAGE_COLORS, type DealStage } from '@/lib/constants';
import type { Deal, ProjectDto, TeamUser, Lead } from '@/lib/types';
import { Button, Card, ErrorState, Field, Input, KpiCard, Select, Skeleton } from '@/components/ui/primitives';
import { Modal, ConfirmDialog, useToast } from '@/components/ui/overlays';
import { DropdownMenu, MenuItem } from '@/components/ui/dropdown';

interface PipelineData {
  columns: Record<DealStage, Deal[]>;
  summary: {
    openCount: number;
    openValueEgp: number;
    weightedValueEgp: number;
    wonCount: number;
    wonValueEgp: number;
    lostCount: number;
    lostValueEgp: number;
  };
}

export default function PipelinePage({ params }: { params: { locale: string } }) {
  const locale: Locale = params.locale === 'en' ? 'en' : 'ar';
  const t = getT(locale);
  const toast = useToast();
  const { can } = useSession();
  const { data, loading, error, reload } = useApi<PipelineData>('/pipeline');
  const team = useApi<{ items: TeamUser[] }>(can('pipeline.manage') ? '/users' : null);
  const projects = useApi<{ items: ProjectDto[] }>(can('projects.view') ? '/projects' : null);

  const [showCreate, setShowCreate] = useState(false);
  const [deleting, setDeleting] = useState<Deal | null>(null);

  const move = async (deal: Deal, stage: DealStage, lostReason?: string) => {
    if (deal.stage === stage) return;
    try {
      await apiPost(`/pipeline/${deal.id}/stage`, { stage, ...(stage === 'LOST' && lostReason ? { lostReason } : {}) });
      reload();
      toast.success(t('pipeline.stageChanged'));
    } catch {
      toast.error(t('error.UNEXPECTED'));
    }
  };

  const remove = async (deal: Deal) => {
    try {
      await apiDelete(`/pipeline/${deal.id}`);
      setDeleting(null);
      reload();
      toast.success(t('common.deleted'));
    } catch {
      toast.error(t('error.UNEXPECTED'));
    }
  };

  if (error) return <ErrorState message={t('error.UNEXPECTED')} onRetry={reload} />;

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-ink">{t('pipeline.title')}</h1>
          <p className="mt-0.5 text-xs text-muted">{t('pipeline.subtitle')}</p>
        </div>
        {can('pipeline.manage') && (
          <Button size="sm" onClick={() => setShowCreate(true)}>+ {t('pipeline.create')}</Button>
        )}
      </header>

      {loading || !data ? (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-24 rounded-xl" />)}</div>
      ) : (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          <KpiCard label={t('pipeline.openDeals')} value={data.summary.openCount} hint={egp(data.summary.openValueEgp, locale)} />
          <KpiCard label={t('pipeline.weighted')} value={egp(data.summary.weightedValueEgp, locale)} hint={t('pipeline.weightedHint')} />
          <KpiCard label={t('pipeline.won')} value={data.summary.wonCount} hint={egp(data.summary.wonValueEgp, locale)} />
          <KpiCard label={t('pipeline.lost')} value={data.summary.lostCount} hint={egp(data.summary.lostValueEgp, locale)} />
        </div>
      )}

      {loading || !data ? (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-64 rounded-xl" />)}</div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {DEAL_STAGES.map((stage) => {
            const deals = data.columns[stage] ?? [];
            return (
              <div key={stage} className="flex flex-col rounded-xl border border-line bg-card">
                <div className="flex items-center justify-between px-3 py-2.5" style={{ backgroundColor: DEAL_STAGE_COLORS[stage].bg }}>
                  <span className="text-xs font-semibold" style={{ color: DEAL_STAGE_COLORS[stage].text }}>{t(`deal.${stage}`)}</span>
                  <span className="text-[11px] tabular-nums text-muted">{deals.length}</span>
                </div>
                <div className="flex max-h-[480px] flex-col gap-2 overflow-y-auto p-2">
                  {deals.length === 0 && <p className="py-6 text-center text-[11px] text-muted/60">{t('common.noData')}</p>}
                  {deals.map((d) => (
                    <div key={d.id} className="rounded-lg border border-line bg-card p-2.5">
                      <div className="flex items-start justify-between gap-1">
                        <p className="text-xs font-semibold text-ink">{d.title}</p>
                        {can('pipeline.manage') && (
                          <DropdownMenu align="end" trigger={<button aria-label="deal actions" className="px-1 text-muted hover:text-ink">⋯</button>}>
                            {(close) => (
                              <div className="max-h-60 overflow-y-auto">
                                <p className="px-3 py-1 text-[10px] font-semibold text-muted">{t('leads.moveTo')}</p>
                                {DEAL_STAGES.filter((s) => s !== d.stage).map((s) => (
                                  <MenuItem
                                    key={s}
                                    onClick={() => {
                                      void move(d, s, s === 'LOST' ? t('pipeline.defaultLostReason') : undefined);
                                      close();
                                    }}
                                  >
                                    {t(`deal.${s}`)}
                                  </MenuItem>
                                ))}
                                <div className="my-1 border-t border-line" />
                                <MenuItem danger onClick={() => { setDeleting(d); close(); }}>{t('common.delete')}</MenuItem>
                              </div>
                            )}
                          </DropdownMenu>
                        )}
                      </div>
                      <p className="mt-1 text-xs font-bold text-primary tabular-nums">{egp(d.valueEgp, locale)}</p>
                      <div className="mt-1 flex items-center justify-between text-[10px] text-muted">
                        <span>{d.salesUserName ?? '—'}</span>
                        <span className="tabular-nums">{d.probability}% · {d.expectedCloseAt ? formatDate(d.expectedCloseAt, locale) : '—'}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <CreateDealModal
        open={showCreate}
        onClose={() => setShowCreate(false)}
        locale={locale}
        team={team.data?.items ?? []}
        projects={projects.data?.items ?? []}
        onCreated={reload}
      />

      <ConfirmDialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && void remove(deleting)}
        title={t('pipeline.deleteTitle')}
        message={t('pipeline.deleteConfirm')}
        confirmLabel={t('common.delete')}
        cancelLabel={t('common.cancel')}
        danger
      />
    </div>
  );
}

function CreateDealModal({
  open,
  onClose,
  locale,
  team,
  projects,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  locale: Locale;
  team: TeamUser[];
  projects: ProjectDto[];
  onCreated: () => void;
}) {
  const t = getT(locale);
  const toast = useToast();
  const [form, setForm] = useState({ title: '', valueEgp: '', stage: 'NEW', probability: '20', expectedCloseAt: '', salesUserId: '', projectId: '' });
  const [loading, setLoading] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async () => {
    if (!form.title || !form.valueEgp || !form.salesUserId) {
      toast.error(t('pipeline.fillRequired'));
      return;
    }
    setLoading(true);
    try {
      await apiPost('/pipeline', {
        title: form.title,
        valueEgp: Number(form.valueEgp),
        stage: form.stage,
        probability: Number(form.probability),
        expectedCloseAt: form.expectedCloseAt ? new Date(form.expectedCloseAt).toISOString() : null,
        salesUserId: form.salesUserId,
        projectId: form.projectId || null,
      });
      toast.success(t('pipeline.created'));
      onCreated();
      onClose();
      setForm({ title: '', valueEgp: '', stage: 'NEW', probability: '20', expectedCloseAt: '', salesUserId: '', projectId: '' });
    } catch (err) {
      void errCode(err);
      toast.error(t('error.UNEXPECTED'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('pipeline.create')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
          <Button onClick={() => void submit()} loading={loading}>{t('common.save')}</Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('pipeline.dealTitle')} required className="sm:col-span-2">
          <Input value={form.title} onChange={set('title')} />
        </Field>
        <Field label={t('pipeline.value')} required>
          <Input dir="ltr" inputMode="numeric" value={form.valueEgp} onChange={set('valueEgp')} placeholder="EGP" />
        </Field>
        <Field label={t('pipeline.stage')}>
          <Select value={form.stage} onChange={set('stage')}>
            {DEAL_STAGES.map((s) => <option key={s} value={s}>{t(`deal.${s}`)}</option>)}
          </Select>
        </Field>
        <Field label={t('pipeline.probability')}>
          <Input dir="ltr" inputMode="numeric" value={form.probability} onChange={set('probability')} placeholder="0-100" />
        </Field>
        <Field label={t('pipeline.expectedClose')}>
          <Input type="date" value={form.expectedCloseAt} onChange={set('expectedCloseAt')} />
        </Field>
        <Field label={t('pipeline.salesperson')} required>
          <Select value={form.salesUserId} onChange={set('salesUserId')}>
            <option value="">—</option>
            {team.filter((u) => u.status === 'ACTIVE').map((u) => <option key={u.id} value={u.id}>{u.fullName}</option>)}
          </Select>
        </Field>
        <Field label={t('leads.project')}>
          <Select value={form.projectId} onChange={set('projectId')}>
            <option value="">—</option>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
        </Field>
      </div>
    </Modal>
  );
}
