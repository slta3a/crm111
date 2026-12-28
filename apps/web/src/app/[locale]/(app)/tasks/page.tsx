'use client';

/**
 * Tasks — buckets (today / overdue / upcoming / completed), creation with
 * lead link, completion, plus the "uncontacted new leads" work banner.
 */
import { useState } from 'react';
import { apiPatch, apiPost } from '@/lib/api';
import { getT, type Locale } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { useApi } from '@/lib/useApi';
import { formatDateTime, toDateTimeInput } from '@/lib/format';
import { PRIORITIES, TASK_BUCKETS, TASK_TYPES, type TaskBucket } from '@/lib/constants';
import type { Lead, Paginated, TaskDto, TeamUser } from '@/lib/types';
import { Badge, Button, Card, ErrorState, Field, Input, Select, Skeleton, StatusBadge, EmptyState } from '@/components/ui/primitives';
import { Modal, useToast } from '@/components/ui/overlays';
import { PRIORITY_COLORS } from '@/lib/constants';

interface TasksResponse extends Paginated<TaskDto> {
  meta: { uncontactedNewLeads: number };
}

export default function TasksPage({ params }: { params: { locale: string } }) {
  const locale: Locale = params.locale === 'en' ? 'en' : 'ar';
  const t = getT(locale);
  const toast = useToast();
  const { can } = useSession();
  const [bucket, setBucket] = useState<TaskBucket>('today');
  const { data, loading, error, reload } = useApi<TasksResponse>(`/tasks?bucket=${bucket}&pageSize=50`);
  const leads = useApi<Paginated<Lead>>(can('leads.view') ? '/leads?pageSize=100' : null);
  const team = useApi<{ items: TeamUser[] }>(can('team.view') ? '/users' : null);
  const [showCreate, setShowCreate] = useState(false);

  const complete = async (task: TaskDto) => {
    try {
      await apiPost(`/tasks/${task.id}/complete`);
      toast.success(t('tasks.completed'));
      reload();
    } catch {
      toast.error(t('error.UNEXPECTED'));
    }
  };

  const cancel = async (task: TaskDto) => {
    try {
      await apiPatch(`/tasks/${task.id}`, { status: 'CANCELLED' });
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
          <h1 className="text-xl font-bold text-ink">{t('tasks.title')}</h1>
          <p className="mt-0.5 text-xs text-muted">{t('tasks.subtitle')}</p>
        </div>
        {can('tasks.create') && (
          <Button size="sm" onClick={() => setShowCreate(true)}>+ {t('tasks.create')}</Button>
        )}
      </header>

      {data?.meta?.uncontactedNewLeads ? (
        data.meta.uncontactedNewLeads > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-warning/30 bg-[#FFFBEB] px-4 py-3 text-xs text-warning">
            <span>
              <strong className="tabular-nums">{data.meta.uncontactedNewLeads}</strong> {t('tasks.uncontactedBanner')}
            </span>
          </div>
        )
      ) : null}

      <div className="flex gap-1.5 overflow-x-auto">
        {TASK_BUCKETS.map((b) => (
          <button
            key={b}
            onClick={() => setBucket(b)}
            className={`h-9 shrink-0 rounded-lg px-4 text-xs font-medium transition-colors ${
              bucket === b ? 'bg-primary text-white' : 'border border-line bg-card text-muted hover:text-ink'
            }`}
          >
            {t(`tasks.bucket.${b}`)}
          </button>
        ))}
      </div>

      <Card className="overflow-hidden">
        {loading ? (
          <div className="flex flex-col gap-3 p-4">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-16 rounded-lg" />)}</div>
        ) : (data?.items ?? []).length === 0 ? (
          <EmptyState title={t('tasks.empty')} hint={t('tasks.emptyHint')} />
        ) : (
          <ul className="divide-y divide-line/60">
            {data!.items.map((task) => (
              <li key={task.id} className="flex flex-wrap items-center gap-3 px-4 py-3 transition-colors hover:bg-base/50">
                <button
                  onClick={() => void complete(task)}
                  disabled={task.status === 'DONE'}
                  aria-label={t('tasks.complete')}
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors ${
                    task.status === 'DONE' ? 'border-success bg-success text-white' : 'border-line hover:border-primary'
                  }`}
                >
                  {task.status === 'DONE' && '✓'}
                </button>
                <div className="min-w-0 flex-1">
                  <p className={`text-sm font-medium ${task.status === 'DONE' ? 'text-muted line-through' : 'text-ink'}`}>{task.title}</p>
                  <p className="truncate text-xs text-muted">
                    {t(`taskType.${task.type}`)}
                    {task.leadName ? ` · ${task.leadName}` : ''}
                    {task.assigneeName ? ` · ${task.assigneeName}` : ''}
                  </p>
                </div>
                <StatusBadge label={t(`priority.${task.priority}`)} palette={PRIORITY_COLORS[task.priority]} />
                <span className={`text-xs tabular-nums ${new Date(task.dueAt) < new Date() && task.status !== 'DONE' ? 'font-bold text-danger' : 'text-muted'}`}>
                  {formatDateTime(task.dueAt, locale)}
                </span>
                {task.status !== 'DONE' && task.status !== 'CANCELLED' && can('tasks.update') && (
                  <Button variant="ghost" size="sm" onClick={() => void cancel(task)}>
                    {t('common.cancel')}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <CreateTaskModal
        open={showCreate}
        onClose={() => setShowCreate(false)}
        locale={locale}
        leads={leads.data?.items ?? []}
        team={team.data?.items ?? []}
        onCreated={reload}
      />
    </div>
  );
}

function CreateTaskModal({
  open,
  onClose,
  locale,
  leads,
  team,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  locale: Locale;
  leads: Lead[];
  team: TeamUser[];
  onCreated: () => void;
}) {
  const t = getT(locale);
  const toast = useToast();
  const { can } = useSession();
  const [form, setForm] = useState({
    title: '', description: '', type: 'FOLLOW_UP_CALL', priority: 'MEDIUM',
    dueAt: toDateTimeInput(new Date(Date.now() + 86400000)), leadId: '', assigneeId: '',
  });
  const [loading, setLoading] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async () => {
    if (!form.title || !form.dueAt) {
      toast.error(t('pipeline.fillRequired'));
      return;
    }
    setLoading(true);
    try {
      await apiPost('/tasks', {
        title: form.title,
        description: form.description || null,
        type: form.type,
        priority: form.priority,
        dueAt: new Date(form.dueAt).toISOString(),
        leadId: form.leadId || null,
        ...(form.assigneeId ? { assigneeId: form.assigneeId } : {}),
      });
      toast.success(t('tasks.created'));
      onCreated();
      onClose();
      setForm({ title: '', description: '', type: 'FOLLOW_UP_CALL', priority: 'MEDIUM', dueAt: toDateTimeInput(new Date(Date.now() + 86400000)), leadId: '', assigneeId: '' });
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
      title={t('tasks.create')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
          <Button onClick={() => void submit()} loading={loading}>{t('common.save')}</Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('tasks.taskTitle')} required className="sm:col-span-2">
          <Input value={form.title} onChange={set('title')} />
        </Field>
        <Field label={t('tasks.type')}>
          <Select value={form.type} onChange={set('type')}>
            {TASK_TYPES.map((x) => <option key={x} value={x}>{t(`taskType.${x}`)}</option>)}
          </Select>
        </Field>
        <Field label={t('leads.priority')}>
          <Select value={form.priority} onChange={set('priority')}>
            {PRIORITIES.map((p) => <option key={p} value={p}>{t(`priority.${p}`)}</option>)}
          </Select>
        </Field>
        <Field label={t('tasks.dueAt')} required>
          <Input type="datetime-local" value={form.dueAt} onChange={set('dueAt')} />
        </Field>
        <Field label={t('tasks.linkedLead')}>
          <Select value={form.leadId} onChange={set('leadId')}>
            <option value="">—</option>
            {leads.map((l) => <option key={l.id} value={l.id}>{l.fullName}</option>)}
          </Select>
        </Field>
        {can('tasks.assign') && (
          <Field label={t('tasks.assignee')} className="sm:col-span-2">
            <Select value={form.assigneeId} onChange={set('assigneeId')}>
              <option value="">{t('tasks.myself')}</option>
              {team.filter((u) => u.status === 'ACTIVE' && u.role !== 'COMPANY_ADMIN').map((u) => (
                <option key={u.id} value={u.id}>{u.fullName}</option>
              ))}
            </Select>
          </Field>
        )}
      </div>
    </Modal>
  );
}
