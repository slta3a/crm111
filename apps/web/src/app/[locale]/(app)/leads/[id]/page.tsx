'use client';

/**
 * Lead detail — info card, status timeline, notes, tasks, activities,
 * calls + manual call logging.
 */
import { useState } from 'react';
import Link from 'next/link';
import { apiPost, errCode } from '@/lib/api';
import { getT, type Locale } from '@/lib/i18n';
import { useApi } from '@/lib/useApi';
import { egp, formatDate, formatDateTime } from '@/lib/format';
import { LEAD_STATUSES, LEAD_STATUS_COLORS, type LeadStatus } from '@/lib/constants';
import type { LeadDetail } from '@/lib/types';
import { Button, Card, ErrorState, Field, Input, Select, StatusBadge, Textarea, Skeleton, Badge } from '@/components/ui/primitives';
import { Modal, useToast } from '@/components/ui/overlays';

export default function LeadDetailPage({ params }: { params: { locale: string; id: string } }) {
  const locale: Locale = params.locale === 'en' ? 'en' : 'ar';
  const t = getT(locale);
  const toast = useToast();
  const { data, loading, error, reload } = useApi<LeadDetail>(`/leads/${params.id}`);
  const [note, setNote] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const [showCall, setShowCall] = useState(false);

  if (error) return <ErrorState message={t('error.UNEXPECTED')} onRetry={reload} />;
  if (loading || !data) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-8 w-48" />
        <div className="grid gap-4 lg:grid-cols-3"><Skeleton className="h-72 rounded-xl" /><Skeleton className="h-72 rounded-xl" /><Skeleton className="h-72 rounded-xl" /></div>
      </div>
    );
  }

  const changeStatus = async (status: LeadStatus) => {
    if (status === data.status) return;
    try {
      await apiPost(`/leads/${data.id}/status`, { status });
      toast.success(t('leads.statusChanged'));
      reload();
    } catch (err) {
      toast.error(errCode(err) === 'INVALID_TRANSITION' ? t('leads.invalidTransition') : t('error.UNEXPECTED'));
    }
  };

  const addNote = async () => {
    if (!note.trim()) return;
    setSavingNote(true);
    try {
      await apiPost(`/leads/${data.id}/notes`, { body: note.trim() });
      setNote('');
      toast.success(t('leads.noteAdded'));
      reload();
    } catch {
      toast.error(t('error.UNEXPECTED'));
    } finally {
      setSavingNote(false);
    }
  };

  const info: Array<[string, string]> = [
    [t('auth.phone'), data.phone],
    [t('auth.email'), data.email ?? '—'],
    [t('leads.budget'), data.budgetEgp ? egp(data.budgetEgp, locale) : '—'],
    [t('leads.location'), data.preferredLocation ?? '—'],
    [t('leads.unitType'), data.preferredUnitType ? t(`unitType.${data.preferredUnitType}`) : '—'],
    [t('leads.project'), data.projectName ?? '—'],
    [t('leads.source'), data.sourceName ?? '—'],
    [t('leads.assignee'), data.assignedSalesName ?? t('leads.unassigned')],
    [t('leads.createdAt'), formatDate(data.createdAt, locale)],
    [t('leads.lastContact'), data.lastContactedAt ? formatDateTime(data.lastContactedAt, locale) : '—'],
  ];

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link href={`/${locale}/leads`} className="text-sm text-muted hover:text-primary">← {t('nav.leads')}</Link>
          <h1 className="text-xl font-bold text-ink">{data.fullName}</h1>
          <StatusBadge label={t(`lead.status.${data.status}`)} palette={LEAD_STATUS_COLORS[data.status]} />
        </div>
        <div className="flex items-center gap-2">
          <Select
            value={data.status}
            onChange={(e) => void changeStatus(e.target.value as LeadStatus)}
            className="h-9 w-40 py-0 text-xs"
            aria-label={t('leads.changeStatus')}
          >
            {LEAD_STATUSES.map((s) => (
              <option key={s} value={s}>{t(`lead.status.${s}`)}</option>
            ))}
          </Select>
          <Button variant="secondary" size="sm" onClick={() => setShowCall(true)}>
            ☎ {t('calls.logCall')}
          </Button>
        </div>
      </header>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title={t('leads.info')}>
          <dl className="grid grid-cols-1 gap-2 text-sm">
            {info.map(([k, v]) => (
              <div key={k} className="flex items-start justify-between gap-3 border-b border-line/50 pb-2 last:border-0">
                <dt className="shrink-0 text-xs text-muted">{k}</dt>
                <dd className="text-end text-xs font-medium text-ink">{v}</dd>
              </div>
            ))}
          </dl>
        </Card>

        <Card title={t('leads.notes')}>
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-2">
              <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('leads.notePlaceholder')} className="min-h-[70px]" />
              <Button size="sm" onClick={() => void addNote()} loading={savingNote} className="self-end">
                {t('leads.addNote')}
              </Button>
            </div>
            <div className="flex max-h-72 flex-col gap-2 overflow-y-auto">
              {data.notes.length === 0 && <p className="py-4 text-center text-xs text-muted">{t('common.noData')}</p>}
              {data.notes.map((n) => (
                <div key={n.id} className="rounded-lg bg-base p-3">
                  <p className="text-xs text-ink">{n.body}</p>
                  <p className="mt-1 text-[10px] text-muted">{n.author} · {formatDateTime(n.createdAt, locale)}</p>
                </div>
              ))}
            </div>
          </div>
        </Card>

        <div className="flex flex-col gap-4">
          <Card title={t('leads.tasks')}>
            {data.tasks.length === 0 ? (
              <p className="py-3 text-center text-xs text-muted">{t('common.noData')}</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {data.tasks.map((task) => (
                  <li key={task.id} className="flex items-center justify-between gap-2 rounded-lg border border-line px-3 py-2">
                    <span className="text-xs text-ink">{task.title}</span>
                    <Badge bg={task.status === 'DONE' ? '#ECFDF5' : '#F8FAFC'} text={task.status === 'DONE' ? '#047857' : '#475569'}>
                      {formatDate(task.dueAt, locale)}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title={t('leads.calls')}>
            {data.calls.length === 0 ? (
              <p className="py-3 text-center text-xs text-muted">{t('common.noData')}</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {data.calls.map((c) => (
                  <li key={c.id} className="flex items-center justify-between gap-2 rounded-lg border border-line px-3 py-2">
                    <span className="text-xs text-ink">{c.outcome ?? t('calls.call')}</span>
                    <span className="text-[10px] text-muted tabular-nums">
                      {Math.floor(c.durationSec / 60)}′ · {formatDate(c.occurredAt, locale)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>

      <Card title={t('leads.activityTimeline')}>
        {data.activities.length === 0 ? (
          <p className="py-3 text-center text-xs text-muted">{t('common.noData')}</p>
        ) : (
          <ol className="flex flex-col gap-3 border-s border-line ps-4">
            {data.activities.map((a) => (
              <li key={a.id} className="relative">
                <span className="absolute -start-[21px] top-1.5 h-2.5 w-2.5 rounded-full bg-primary" />
                <p className="text-xs font-semibold text-ink">{t(`activity.${a.type}`) !== `activity.${a.type}` ? t(`activity.${a.type}`) : a.type}</p>
                <p className="text-[11px] text-muted">{formatDateTime(a.createdAt, locale)}</p>
              </li>
            ))}
          </ol>
        )}
      </Card>

      <LogCallModal open={showCall} onClose={() => setShowCall(false)} locale={locale} leadId={data.id} onLogged={reload} />
    </div>
  );
}

function LogCallModal({ open, onClose, locale, leadId, onLogged }: { open: boolean; onClose: () => void; locale: Locale; leadId: string; onLogged: () => void }) {
  const t = getT(locale);
  const toast = useToast();
  const [durationMin, setDurationMin] = useState('5');
  const [outcome, setOutcome] = useState('');
  const [consent, setConsent] = useState(true);
  const [transcript, setTranscript] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    setLoading(true);
    try {
      await apiPost('/ai/calls', {
        leadId,
        direction: 'OUTBOUND',
        durationSec: Math.max(0, Number(durationMin) * 60),
        outcome: outcome || null,
        consentObtained: consent,
        transcript: transcript || undefined,
      });
      toast.success(t('calls.logged'));
      onLogged();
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
      title={t('calls.logCall')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
          <Button onClick={() => void submit()} loading={loading}>{t('common.save')}</Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label={t('calls.durationMin')} required>
          <Input dir="ltr" inputMode="numeric" value={durationMin} onChange={(e) => setDurationMin(e.target.value.replace(/\D/g, ''))} />
        </Field>
        <Field label={t('calls.outcome')}>
          <Input value={outcome} onChange={(e) => setOutcome(e.target.value)} placeholder={t('calls.outcomePlaceholder')} />
        </Field>
        <Field label={t('calls.transcript')}>
          <Textarea value={transcript} onChange={(e) => setTranscript(e.target.value)} placeholder={t('calls.transcriptPlaceholder')} />
        </Field>
        <label className="flex cursor-pointer items-center gap-2 text-xs text-muted">
          <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="h-4 w-4 accent-[#0F766E]" />
          {t('calls.consent')}
        </label>
      </div>
    </Modal>
  );
}
