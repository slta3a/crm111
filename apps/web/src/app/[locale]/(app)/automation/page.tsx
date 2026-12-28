'use client';

/**
 * Automation — visual rules (trigger + conditions + actions) with an
 * execution log per rule.
 */
import { useState } from 'react';
import { apiDelete, apiPatch, apiPost } from '@/lib/api';
import { getT, type Locale } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { useApi } from '@/lib/useApi';
import { formatDateTime } from '@/lib/format';
import { Badge, Button, Card, EmptyState, ErrorState, Field, Input, Select, Skeleton, Textarea } from '@/components/ui/primitives';
import { Drawer, Modal, useToast } from '@/components/ui/overlays';

interface AutomationRule {
  id: string;
  name: string;
  trigger: string;
  conditions: Array<{ field: string; op: string; value: string | number }>;
  actions: Array<{ type: string; config: Record<string, unknown> }>;
  isActive: boolean;
  lastRunAt?: string | null;
  executionsCount: number;
}

interface ExecutionDto {
  id: string;
  ruleId: string;
  leadId?: string | null;
  status: 'SUCCESS' | 'FAILED' | 'SKIPPED';
  result?: { actions?: Array<{ action: string; outcome: string; detail?: string }> } | null;
  error?: string | null;
  createdAt: string;
}

const TRIGGERS = ['LEAD_CREATED', 'LEAD_STATUS_CHANGED', 'LEAD_STALE', 'FOLLOW_UP_DUE', 'SLA_BREACH', 'DAILY'];
const ACTIONS = ['AUTO_ASSIGN', 'NOTIFY_ROLE', 'NOTIFY_USER', 'CREATE_TASK', 'WHATSAPP_SEND', 'REASSIGN_OVERDUE'];
const CONDITION_FIELDS = ['status', 'priority', 'sourceKey', 'budgetEgp', 'daysSinceContact'];
const CONDITION_OPS = ['equals', 'not_equals', 'gt', 'lt'];

export default function AutomationPage({ params }: { params: { locale: string } }) {
  const locale: Locale = params.locale === 'en' ? 'en' : 'ar';
  const t = getT(locale);
  const toast = useToast();
  const { can } = useSession();
  const { data, loading, error, reload } = useApi<{ items: AutomationRule[] }>('/automations');

  const [editing, setEditing] = useState<AutomationRule | 'new' | null>(null);
  const [executionsFor, setExecutionsFor] = useState<AutomationRule | null>(null);

  const toggleActive = async (rule: AutomationRule) => {
    try {
      await apiPatch(`/automations/${rule.id}`, { isActive: !rule.isActive });
      reload();
    } catch {
      toast.error(t('error.UNEXPECTED'));
    }
  };

  const remove = async (rule: AutomationRule) => {
    try {
      await apiDelete(`/automations/${rule.id}`);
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
          <h1 className="text-xl font-bold text-ink">{t('automation.title')}</h1>
          <p className="mt-0.5 text-xs text-muted">{t('automation.subtitle')}</p>
        </div>
        {can('automations.manage') && <Button size="sm" onClick={() => setEditing('new')}>+ {t('automation.create')}</Button>}
      </header>

      {loading ? (
        <div className="flex flex-col gap-3">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-24 rounded-xl" />)}</div>
      ) : (data?.items ?? []).length === 0 ? (
        <Card><EmptyState title={t('automation.empty')} hint={t('automation.emptyHint')} /></Card>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {data!.items.map((rule) => (
            <Card key={rule.id}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-ink">{rule.name}</h2>
                  <p className="mt-0.5 text-xs text-muted">{t(`automation.trigger.${rule.trigger}`)}</p>
                </div>
                <Badge bg={rule.isActive ? '#ECFDF5' : '#F8FAFC'} text={rule.isActive ? '#047857' : '#64748B'}>
                  {rule.isActive ? t('automation.active') : t('automation.paused')}
                </Badge>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {rule.actions.map((a, i) => (
                  <Badge key={i} bg="#F0FDFA" text="#0F766E">{t(`automation.action.${a.type}`)}</Badge>
                ))}
              </div>
              <p className="mt-3 text-[11px] text-muted">
                {t('automation.runs')}: {rule.executionsCount} · {rule.lastRunAt ? formatDateTime(rule.lastRunAt, locale) : '—'}
              </p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                <Button variant="secondary" size="sm" onClick={() => setExecutionsFor(rule)}>{t('automation.log')}</Button>
                {can('automations.manage') && (
                  <>
                    <Button variant="secondary" size="sm" onClick={() => setEditing(rule)}>{t('common.edit')}</Button>
                    <Button variant="ghost" size="sm" onClick={() => void toggleActive(rule)}>
                      {rule.isActive ? t('automation.pause') : t('automation.activate')}
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => void remove(rule)}>✕</Button>
                  </>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}

      <RuleModal
        rule={editing === 'new' ? null : editing}
        open={editing !== null}
        onClose={() => setEditing(null)}
        locale={locale}
        onSaved={reload}
      />

      <ExecutionsDrawer rule={executionsFor} onClose={() => setExecutionsFor(null)} locale={locale} />
    </div>
  );
}

function RuleModal({ rule, open, onClose, locale, onSaved }: { rule: AutomationRule | null; open: boolean; onClose: () => void; locale: Locale; onSaved: () => void }) {
  const t = getT(locale);
  const toast = useToast();
  const [name, setName] = useState('');
  const [trigger, setTrigger] = useState('LEAD_CREATED');
  const [daysSince, setDaysSince] = useState('30');
  const [actions, setActions] = useState<Set<string>>(new Set(['AUTO_ASSIGN']));
  const [taskTitle, setTaskTitle] = useState('');
  const [loading, setLoading] = useState(false);
  const [hydratedFor, setHydratedFor] = useState<string | null>(null);

  const ruleId = rule?.id ?? 'new';
  if (open && hydratedFor !== ruleId) {
    setHydratedFor(ruleId);
    setName(rule?.name ?? '');
    setTrigger(rule?.trigger ?? 'LEAD_CREATED');
    const cond = rule?.conditions?.find((c) => c.field === 'daysSinceContact');
    setDaysSince(cond ? String(cond.value) : '30');
    setActions(new Set((rule?.actions ?? [{ type: 'AUTO_ASSIGN', config: {} }]).map((a) => a.type)));
    setTaskTitle(String((rule?.actions ?? []).find((a) => a.type === 'CREATE_TASK')?.config?.title ?? ''));
  }

  const toggleAction = (a: string) => {
    setActions((prev) => {
      const next = new Set(prev);
      if (next.has(a)) next.delete(a);
      else next.add(a);
      return next;
    });
  };

  const submit = async () => {
    if (!name || actions.size === 0) {
      toast.error(t('pipeline.fillRequired'));
      return;
    }
    setLoading(true);
    try {
      const body = {
        name,
        trigger,
        isActive: rule?.isActive ?? true,
        conditions:
          trigger === 'LEAD_STALE' || trigger === 'SLA_BREACH'
            ? [{ field: 'daysSinceContact', op: 'equals', value: Number(daysSince) || 30 }]
            : [],
        actions: [...actions].map((type) => ({
          type,
          config:
            type === 'CREATE_TASK'
              ? { title: taskTitle || undefined, dueInHours: 24, taskType: 'FOLLOW_UP_CALL' }
              : type === 'NOTIFY_ROLE'
                ? { role: 'MANAGER' }
                : {},
        })),
      };
      if (rule) await apiPatch(`/automations/${rule.id}`, body);
      else await apiPost('/automations', body);
      toast.success(t('common.saved'));
      onSaved();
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
      title={rule ? t('automation.edit') : t('automation.create')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
          <Button onClick={() => void submit()} loading={loading}>{t('common.save')}</Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label={t('automation.ruleName')} required><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label={t('automation.trigger')}>
          <Select value={trigger} onChange={(e) => setTrigger(e.target.value)}>
            {TRIGGERS.map((x) => <option key={x} value={x}>{t(`automation.trigger.${x}`)}</option>)}
          </Select>
        </Field>
        {(trigger === 'LEAD_STALE' || trigger === 'SLA_BREACH') && (
          <Field label={t('automation.daysSince')} required>
            <Input dir="ltr" inputMode="numeric" value={daysSince} onChange={(e) => setDaysSince(e.target.value.replace(/\D/g, ''))} />
          </Field>
        )}
        <div>
          <p className="mb-1.5 text-xs font-medium text-muted">{t('automation.actions')}</p>
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            {ACTIONS.map((a) => (
              <label key={a} className="flex cursor-pointer items-center gap-2 rounded-lg border border-line px-3 py-2 text-xs text-ink">
                <input type="checkbox" checked={actions.has(a)} onChange={() => toggleAction(a)} className="h-3.5 w-3.5 accent-[#0F766E]" />
                {t(`automation.action.${a}`)}
              </label>
            ))}
          </div>
          {actions.has('CREATE_TASK') && (
            <div className="mt-2">
              <Field label={t('automation.taskTitle')}><Input value={taskTitle} onChange={(e) => setTaskTitle(e.target.value)} /></Field>
            </div>
          )}
        </div>
        {actions.has('WHATSAPP_SEND') && (
          <p className="rounded-lg bg-[#FFFBEB] px-3 py-2 text-[11px] text-warning">{t('automation.waPolicy')}</p>
        )}
      </div>
    </Modal>
  );
}

function ExecutionsDrawer({ rule, onClose, locale }: { rule: AutomationRule | null; onClose: () => void; locale: Locale }) {
  const t = getT(locale);
  const { data, loading } = useApi<ExecutionDto[]>(rule ? `/automations/${rule.id}/executions` : null);

  return (
    <Drawer open={rule !== null} onClose={onClose} title={t('automation.log')}>
      {loading ? (
        <div className="flex flex-col gap-3">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-16 rounded-lg" />)}</div>
      ) : (data ?? []).length === 0 ? (
        <EmptyState title={t('automation.noExecutions')} />
      ) : (
        <ul className="flex flex-col gap-2">
          {(data ?? []).map((ex) => (
            <li key={ex.id} className="rounded-lg border border-line p-3">
              <div className="flex items-center justify-between gap-2">
                <Badge
                  bg={ex.status === 'SUCCESS' ? '#ECFDF5' : ex.status === 'FAILED' ? '#FEF2F2' : '#F8FAFC'}
                  text={ex.status === 'SUCCESS' ? '#047857' : ex.status === 'FAILED' ? '#B91C1C' : '#64748B'}
                >
                  {t(`automation.exec.${ex.status}`)}
                </Badge>
                <span className="text-[10px] text-muted">{formatDateTime(ex.createdAt, locale)}</span>
              </div>
              {ex.result?.actions && (
                <ul className="mt-1.5 flex flex-col gap-0.5">
                  {ex.result.actions.map((a, i) => (
                    <li key={i} className="text-[11px] text-muted">
                      {t(`automation.action.${a.action}`)} — {a.outcome}
                      {a.detail ? ` (${a.detail})` : ''}
                    </li>
                  ))}
                </ul>
              )}
              {ex.error && <p className="mt-1 text-[11px] text-danger">{ex.error}</p>}
            </li>
          ))}
        </ul>
      )}
    </Drawer>
  );
}
