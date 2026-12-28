'use client';

/**
 * Interactive month calendar — site visits, customer meetings, follow-up
 * calls and reminders, with a per-day agenda panel and event creation.
 */
import { useMemo, useState } from 'react';
import { apiDelete, apiPost } from '@/lib/api';
import { getT, type Locale } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { useApi } from '@/lib/useApi';
import { toDateInput } from '@/lib/format';
import { CALENDAR_EVENT_TYPES } from '@/lib/constants';
import type { Lead, Paginated } from '@/lib/types';
import { Button, Card, ErrorState, Field, Input, Select, Skeleton } from '@/components/ui/primitives';
import { Modal, useToast } from '@/components/ui/overlays';

interface EventDto {
  id: string;
  title: string;
  type: string;
  startsAt: string;
  endsAt: string;
  location?: string | null;
  notes?: string | null;
  userId: string;
  userName: string;
  leadId?: string | null;
  leadName?: string | null;
}

const TYPE_COLORS: Record<string, string> = {
  SITE_VISIT: '#0F766E',
  CUSTOMER_MEETING: '#1D4ED8',
  FOLLOW_UP_CALL: '#B45309',
  REMINDER: '#64748B',
  OTHER: '#475569',
};

export default function CalendarPage({ params }: { params: { locale: string } }) {
  const locale: Locale = params.locale === 'en' ? 'en' : 'ar';
  const t = getT(locale);
  const toast = useToast();
  const { can } = useSession();

  const [monthOffset, setMonthOffset] = useState(0);
  const [selectedDay, setSelectedDay] = useState<string>(toDateInput(new Date()));
  const [showCreate, setShowCreate] = useState(false);

  const monthStart = useMemo(() => {
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() + monthOffset);
    return d;
  }, [monthOffset]);
  const monthEnd = useMemo(() => new Date(monthStart.getFullYear(), monthStart.getMonth() + 1, 1), [monthStart]);

  const query = `/calendar?from=${monthStart.toISOString()}&to=${monthEnd.toISOString()}`;
  const { data, loading, error, reload } = useApi<{ items: EventDto[] }>(query);
  const leads = useApi<Paginated<Lead>>(can('calendar.create') ? '/leads?pageSize=100' : null);

  const days = useMemo(() => {
    const pad = (locale === 'ar' ? 6 : 1); // week starts Saturday (ar) / Monday (en)
    const first = new Date(monthStart);
    const shift = (first.getDay() - pad + 7) % 7;
    const total = new Date(monthStart.getFullYear(), monthStart.getMonth() + 1, 0).getDate();
    const cells: Array<Date | null> = Array.from({ length: shift }, () => null);
    for (let i = 1; i <= total; i++) cells.push(new Date(monthStart.getFullYear(), monthStart.getMonth(), i));
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  }, [monthStart, locale]);

  const eventsByDay = useMemo(() => {
    const map = new Map<string, EventDto[]>();
    for (const ev of data?.items ?? []) {
      const key = ev.startsAt.slice(0, 10);
      map.set(key, [...(map.get(key) ?? []), ev]);
    }
    return map;
  }, [data]);

  const monthLabel = monthStart.toLocaleDateString(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { month: 'long', year: 'numeric' });
  const dayEvents = eventsByDay.get(selectedDay) ?? [];
  const weekDays = locale === 'ar'
    ? [t('cal.sat'), t('cal.sun'), t('cal.mon'), t('cal.tue'), t('cal.wed'), t('cal.thu'), t('cal.fri')]
    : [t('cal.mon'), t('cal.tue'), t('cal.wed'), t('cal.thu'), t('cal.fri'), t('cal.sat'), t('cal.sun')];

  const remove = async (id: string) => {
    try {
      await apiDelete(`/calendar/${id}`);
      toast.success(t('common.deleted'));
      reload();
    } catch {
      toast.error(t('error.UNEXPECTED'));
    }
  };

  if (error) return <ErrorState message={t('error.UNEXPECTED')} onRetry={reload} />;

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-ink">{t('calendar.title')}</h1>
          <p className="mt-0.5 text-xs text-muted">{t('calendar.subtitle')}</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" onClick={() => setMonthOffset((m) => m - 1)}>‹</Button>
          <span className="min-w-36 text-center text-sm font-semibold text-ink">{monthLabel}</span>
          <Button variant="secondary" size="sm" onClick={() => setMonthOffset((m) => m + 1)}>›</Button>
          {can('calendar.create') && (
            <Button size="sm" onClick={() => setShowCreate(true)}>+ {t('calendar.create')}</Button>
          )}
        </div>
      </header>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          {loading ? (
            <Skeleton className="h-80 rounded-lg" />
          ) : (
            <>
              <div className="mb-1 grid grid-cols-7 gap-1 text-center text-[10px] font-semibold text-muted">
                {weekDays.map((d) => <span key={d}>{d}</span>)}
              </div>
              <div className="grid grid-cols-7 gap-1">
                {days.map((day, i) => {
                  if (!day) return <div key={`e${i}`} className="h-16 rounded-lg bg-base/40" />;
                  const key = toDateInput(day);
                  const events = eventsByDay.get(key) ?? [];
                  const isToday = key === toDateInput(new Date());
                  const isSel = key === selectedDay;
                  return (
                    <button
                      key={key}
                      onClick={() => setSelectedDay(key)}
                      className={`flex h-16 flex-col items-start gap-1 rounded-lg border p-1.5 transition-colors ${
                        isSel ? 'border-primary bg-primary-soft' : isToday ? 'border-primary/40 bg-card' : 'border-line bg-card hover:border-primary/30'
                      }`}
                    >
                      <span className={`text-xs tabular-nums ${isToday ? 'font-bold text-primary' : 'text-muted'}`}>{day.getDate()}</span>
                      <div className="flex w-full flex-col gap-0.5 overflow-hidden">
                        {events.slice(0, 2).map((ev) => (
                          <span key={ev.id} className="truncate rounded px-1 text-[9px] text-white" style={{ backgroundColor: TYPE_COLORS[ev.type] ?? '#475569' }}>
                            {ev.title}
                          </span>
                        ))}
                        {events.length > 2 && <span className="text-[9px] text-muted">+{events.length - 2}</span>}
                      </div>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </Card>

        <Card title={`${t('calendar.agenda')} · ${selectedDay}`}>
          {dayEvents.length === 0 ? (
            <p className="py-8 text-center text-xs text-muted">{t('calendar.noEvents')}</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {dayEvents.map((ev) => (
                <li key={ev.id} className="flex items-start justify-between gap-2 rounded-lg border border-line p-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-ink">{ev.title}</p>
                    <p className="text-[11px] text-muted">
                      {t(`eventType.${ev.type}`)} · {new Date(ev.startsAt).toLocaleTimeString(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { hour: '2-digit', minute: '2-digit' })}
                      {ev.leadName ? ` · ${ev.leadName}` : ''}
                    </p>
                  </div>
                  {can('calendar.delete') && (
                    <button onClick={() => void remove(ev.id)} className="shrink-0 text-xs text-muted hover:text-danger" aria-label="delete">✕</button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <CreateEventModal
        open={showCreate}
        onClose={() => setShowCreate(false)}
        locale={locale}
        day={selectedDay}
        leads={leads.data?.items ?? []}
        onCreated={reload}
      />
    </div>
  );
}

function CreateEventModal({
  open,
  onClose,
  locale,
  day,
  leads,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  locale: Locale;
  day: string;
  leads: Lead[];
  onCreated: () => void;
}) {
  const t = getT(locale);
  const toast = useToast();
  const [form, setForm] = useState({
    title: '', type: 'SITE_VISIT', startsAt: `${day}T10:00`, endsAt: `${day}T11:00`,
    location: '', notes: '', leadId: '',
  });
  const [loading, setLoading] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async () => {
    if (!form.title || !form.startsAt || !form.endsAt) {
      toast.error(t('pipeline.fillRequired'));
      return;
    }
    setLoading(true);
    try {
      await apiPost('/calendar', {
        title: form.title,
        type: form.type,
        startsAt: new Date(form.startsAt).toISOString(),
        endsAt: new Date(form.endsAt).toISOString(),
        location: form.location || null,
        notes: form.notes || null,
        leadId: form.leadId || null,
      });
      toast.success(t('calendar.created'));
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
      title={t('calendar.create')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
          <Button onClick={() => void submit()} loading={loading}>{t('common.save')}</Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('calendar.eventTitle')} required className="sm:col-span-2">
          <Input value={form.title} onChange={set('title')} />
        </Field>
        <Field label={t('calendar.type')}>
          <Select value={form.type} onChange={set('type')}>
            {CALENDAR_EVENT_TYPES.map((x) => <option key={x} value={x}>{t(`eventType.${x}`)}</option>)}
          </Select>
        </Field>
        <Field label={t('tasks.linkedLead')}>
          <Select value={form.leadId} onChange={set('leadId')}>
            <option value="">—</option>
            {leads.map((l) => <option key={l.id} value={l.id}>{l.fullName}</option>)}
          </Select>
        </Field>
        <Field label={t('calendar.start')} required>
          <Input type="datetime-local" value={form.startsAt} onChange={set('startsAt')} />
        </Field>
        <Field label={t('calendar.end')} required>
          <Input type="datetime-local" value={form.endsAt} onChange={set('endsAt')} />
        </Field>
        <Field label={t('calendar.location')} className="sm:col-span-2">
          <Input value={form.location} onChange={set('location')} />
        </Field>
      </div>
    </Modal>
  );
}
