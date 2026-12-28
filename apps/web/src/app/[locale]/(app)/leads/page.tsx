'use client';

/**
 * Leads — advanced table + kanban (9 statuses), search & filters, bulk
 * assign, CSV import/export (trial-limited server-side), duplicate scan
 * and merge. All actions gated by session permissions (UX only — the API
 * enforces real authorization).
 */
import { useCallback, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { apiDelete, apiDownload, apiPost, apiUpload, errCode } from '@/lib/api';
import { getT, type Locale } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { useApi } from '@/lib/useApi';
import { formatDate, formatPct } from '@/lib/format';
import {
  LEAD_STATUSES,
  LEAD_STATUS_COLORS,
  PRIORITIES,
  UNIT_TYPES,
  type LeadStatus,
  type Priority,
} from '@/lib/constants';
import type { Lead, Paginated, ProjectDto, TeamUser } from '@/lib/types';
import { Badge, Button, Card, ErrorState, Field, Input, Select, Skeleton, StatusBadge, Textarea, EmptyState } from '@/components/ui/primitives';
import { Modal, useToast } from '@/components/ui/overlays';
import { DataTable, type Column } from '@/components/ui/table';
import { DropdownMenu, MenuItem } from '@/components/ui/dropdown';

const SOURCE_KEYS = ['facebook', 'instagram', 'meta_ads', 'tiktok', 'whatsapp', 'website', 'manual', 'other'];

export default function LeadsPage({ params }: { params: { locale: string } }) {
  const locale: Locale = params.locale === 'en' ? 'en' : 'ar';
  const t = getT(locale);
  const router = useRouter();
  const toast = useToast();
  const { can } = useSession();

  const [view, setView] = useState<'table' | 'kanban'>('table');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [projectId, setProjectId] = useState('');
  const [unassigned, setUnassigned] = useState(false);
  const [page, setPage] = useState(1);

  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [showCreate, setShowCreate] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [importResult, setImportResult] = useState<{ created: number; skippedDuplicates: number; failed: number; errors?: Array<{ row: number; error: string }> } | null>(null);
  const [showDupes, setShowDupes] = useState(false);

  const fileRef = useRef<HTMLInputElement>(null);
  const listPath = `/leads?page=${page}&pageSize=20${q ? `&q=${encodeURIComponent(q)}` : ''}${status ? `&status=${status}` : ''}${projectId ? `&projectId=${projectId}` : ''}${unassigned ? '&unassigned=true' : ''}`;
  const { data, loading, error, reload } = useApi<Paginated<Lead>>(listPath);
  const kanban = useApi<{ columns: Record<LeadStatus, Lead[]> }>(view === 'kanban' ? '/leads/kanban' : null);
  const projects = useApi<{ items: ProjectDto[] }>(can('projects.view') ? '/projects' : null);
  const team = useApi<{ items: TeamUser[] }>(can('team.view') ? '/users' : null);

  const statusLabel = useCallback((s: string) => t(`lead.status.${s}`), [t]);

  /* ------------------------------- actions -------------------------------- */

  const onImport = async (file: File) => {
    try {
      const res = await apiUpload<{ created: number; skippedDuplicates: number; failed: number; errors?: Array<{ row: number; error: string }> }>(
        '/leads/import',
        'file',
        file,
      );
      setImportResult(res);
      reload();
      kanban.reload();
    } catch (err) {
      const code = errCode(err);
      if (code === 'TRIAL_LIMIT_REACHED') toast.error(t('leads.trialLimitReached'));
      else toast.error(t('error.UNEXPECTED'));
    }
  };

  const onExport = async () => {
    try {
      await apiDownload(listPath.replace('/leads?', '/leads/export?').replace('page=1&', ''), 'insent-leads.csv');
      toast.success(t('leads.exported'));
    } catch (err) {
      if (errCode(err) === 'TRIAL_LIMIT_REACHED') toast.error(t('leads.trialLimitReached'));
      else toast.error(t('error.UNEXPECTED'));
    }
  };

  const bulkAssign = async (userId: string) => {
    const ids = [...selected];
    try {
      const res = await apiPost<{ succeeded: number; failed: number }>('/leads/bulk', { ids, action: 'assign', userId });
      toast.success(`${res.succeeded} ✓ · ${res.failed} ✕`);
      setSelected(new Set());
      reload();
    } catch {
      toast.error(t('error.UNEXPECTED'));
    }
  };

  const moveLead = async (lead: Lead, to: LeadStatus) => {
    if (lead.status === to) return;
    try {
      await apiPost(`/leads/${lead.id}/status`, { status: to });
      reload();
      kanban.reload();
      toast.success(t('leads.statusChanged'));
    } catch (err) {
      if (errCode(err) === 'INVALID_TRANSITION') toast.error(t('leads.invalidTransition'));
      else toast.error(t('error.UNEXPECTED'));
    }
  };

  /* ------------------------------- rendering ------------------------------- */

  const columns: Column<Lead>[] = useMemo(
    () => [
      {
        key: 'fullName',
        label: t('leads.name'),
        render: (l) => (
          <div>
            <p className="font-medium text-ink">{l.fullName}</p>
            <p className="text-xs text-muted" dir="ltr">{l.phone}</p>
          </div>
        ),
      },
      { key: 'status', label: t('leads.status'), render: (l) => <StatusBadge label={statusLabel(l.status)} palette={LEAD_STATUS_COLORS[l.status]} /> },
      { key: 'sourceName', label: t('leads.source'), hideOnMobile: true, render: (l) => <span className="text-muted">{l.sourceName ?? '—'}</span> },
      { key: 'projectName', label: t('leads.project'), hideOnMobile: true, render: (l) => <span className="text-muted">{l.projectName ?? '—'}</span> },
      { key: 'assignedSalesName', label: t('leads.assignee'), hideOnMobile: true, render: (l) => <span className="text-muted">{l.assignedSalesName ?? t('leads.unassigned')}</span> },
      {
        key: 'nextFollowUpAt',
        label: t('leads.nextFollowUp'),
        hideOnMobile: true,
        render: (l) => (
          <span className={`text-xs tabular-nums ${l.nextFollowUpAt && new Date(l.nextFollowUpAt) < new Date() ? 'text-danger' : 'text-muted'}`}>
            {formatDate(l.nextFollowUpAt, locale)}
          </span>
        ),
      },
      { key: 'createdAt', label: t('leads.createdAt'), hideOnMobile: true, render: (l) => <span className="text-xs text-muted tabular-nums">{formatDate(l.createdAt, locale)}</span> },
      {
        key: 'actions',
        label: '',
        render: (l) => (
          <DropdownMenu
            align="end"
            trigger={<Button variant="ghost" size="sm">⋯</Button>}
          >
            {(close) => (
              <div className="max-h-64 overflow-y-auto">
                <MenuItem onClick={() => { router.push(`/${locale}/leads/${l.id}`); close(); }}>{t('leads.openDetails')}</MenuItem>
                {LEAD_STATUSES.filter((s) => s !== l.status).map((s) => (
                  <MenuItem key={s} onClick={() => { void moveLead(l, s); close(); }}>
                    {t('leads.moveTo')} {statusLabel(s)}
                  </MenuItem>
                ))}
              </div>
            )}
          </DropdownMenu>
        ),
      },
    ],
    [t, locale, router, statusLabel],
  );

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-ink">{t('leads.title')}</h1>
          <p className="mt-0.5 text-xs text-muted">{t('leads.subtitle')}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {can('leads.create') && (
            <Button size="sm" onClick={() => setShowCreate(true)}>+ {t('leads.create')}</Button>
          )}
          {can('leads.import') && (
            <>
              <input
                ref={fileRef}
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void onImport(f);
                  e.target.value = '';
                }}
              />
              <Button variant="secondary" size="sm" onClick={() => fileRef.current?.click()}>
                ⬆ {t('leads.import')}
              </Button>
            </>
          )}
          {can('leads.export') && (
            <Button variant="secondary" size="sm" onClick={() => void onExport()}>
              ⬇ {t('leads.export')}
            </Button>
          )}
          {can('leads.view.duplicates') && (
            <Button variant="ghost" size="sm" onClick={() => setShowDupes(true)}>
              {t('leads.duplicates')}
            </Button>
          )}
          <div className="flex rounded-lg border border-line bg-card p-0.5">
            {(['table', 'kanban'] as const).map((v) => (
              <button
                key={v}
                onClick={() => setView(v)}
                className={`h-7 rounded-md px-3 text-xs transition-colors ${view === v ? 'bg-primary-soft font-semibold text-primary' : 'text-muted hover:text-ink'}`}
              >
                {t(`leads.view.${v}`)}
              </button>
            ))}
          </div>
        </div>
      </header>

      {/* filters */}
      <div className="flex flex-wrap items-center gap-2">
        <Input
          value={q}
          onChange={(e) => { setQ(e.target.value); setPage(1); }}
          placeholder={t('common.search')}
          className="h-9 w-52 text-xs"
        />
        <Select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="h-9 w-36 py-0 text-xs">
          <option value="">{t('leads.allStatuses')}</option>
          {LEAD_STATUSES.map((s) => (
            <option key={s} value={s}>{statusLabel(s)}</option>
          ))}
        </Select>
        <Select value={projectId} onChange={(e) => { setProjectId(e.target.value); setPage(1); }} className="h-9 w-40 py-0 text-xs">
          <option value="">{t('leads.allProjects')}</option>
          {(projects.data?.items ?? []).map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </Select>
        <label className="flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-line bg-card px-3 text-xs text-muted">
          <input type="checkbox" checked={unassigned} onChange={(e) => { setUnassigned(e.target.checked); setPage(1); }} className="h-3.5 w-3.5 accent-[#0F766E]" />
          {t('leads.unassignedOnly')}
        </label>
        {selected.size > 0 && can('leads.assign') && (
          <div className="flex items-center gap-2 rounded-lg border border-primary/30 bg-primary-soft px-3 py-1.5 text-xs">
            <span className="font-semibold text-primary tabular-nums">{selected.size}</span>
            <Select
              className="h-7 w-40 py-0 text-xs"
              value=""
              onChange={(e) => { if (e.target.value) void bulkAssign(e.target.value); }}
            >
              <option value="">{t('leads.bulkAssign')}</option>
              {(team.data?.items ?? []).filter((u) => u.role !== 'COMPANY_ADMIN').map((u) => (
                <option key={u.id} value={u.id}>{u.fullName}</option>
              ))}
            </Select>
          </div>
        )}
      </div>

      {error ? (
        <ErrorState message={t('error.UNEXPECTED')} onRetry={reload} />
      ) : view === 'table' ? (
        <Card className="overflow-hidden">
          <DataTable
            columns={columns}
            rows={data?.items ?? []}
            rowKey={(l) => l.id}
            loading={loading}
            empty={{ title: t('leads.empty'), hint: t('leads.emptyHint') }}
            page={data?.page}
            pageCount={data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : undefined}
            onPage={setPage}
            selectable={can('leads.assign')}
            selected={selected}
            onToggleRow={(id) =>
              setSelected((prev) => {
                const next = new Set(prev);
                if (next.has(id)) next.delete(id);
                else next.add(id);
                return next;
              })
            }
            onToggleAll={(keys, checked) => setSelected(checked ? new Set(keys) : new Set())}
            onRowClick={(l) => router.push(`/${locale}/leads/${l.id}`)}
          />
        </Card>
      ) : loading || !kanban.data ? (
        <div className="grid gap-3 md:grid-cols-3 xl:grid-cols-5">
          {Array.from({ length: 9 }).map((_, i) => (
            <Skeleton key={i} className="h-64 rounded-xl" />
          ))}
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-5">
          {LEAD_STATUSES.map((s) => (
            <div key={s} className="flex flex-col rounded-xl border border-line bg-card">
              <div className="flex items-center justify-between px-3 py-2.5" style={{ backgroundColor: LEAD_STATUS_COLORS[s].bg }}>
                <span className="text-xs font-semibold" style={{ color: LEAD_STATUS_COLORS[s].text }}>{statusLabel(s)}</span>
                <span className="text-[11px] tabular-nums text-muted">{kanban.data?.columns[s]?.length ?? 0}</span>
              </div>
              <div className="flex max-h-[520px] flex-col gap-2 overflow-y-auto p-2">
                {(kanban.data?.columns[s] ?? []).length === 0 && (
                  <p className="py-6 text-center text-[11px] text-muted/60">{t('common.noData')}</p>
                )}
                {(kanban.data?.columns[s] ?? []).map((l) => (
                  <div
                    key={l.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => router.push(`/${locale}/leads/${l.id}`)}
                    onKeyDown={(e) => e.key === 'Enter' && router.push(`/${locale}/leads/${l.id}`)}
                    className="cursor-pointer rounded-lg border border-line bg-card p-2.5 transition-colors hover:border-primary/40 hover:bg-primary-soft/30"
                  >
                    <div className="flex items-start justify-between gap-1">
                      <p className="text-xs font-semibold text-ink">{l.fullName}</p>
                      <DropdownMenu
                        align="end"
                        trigger={<button aria-label="move" className="px-1 text-muted hover:text-ink">⋯</button>}
                      >
                        {(close) => (
                          <div className="max-h-60 overflow-y-auto">
                            <p className="px-3 py-1 text-[10px] font-semibold text-muted">{t('leads.moveTo')}</p>
                            {LEAD_STATUSES.filter((x) => x !== s).map((x) => (
                              <MenuItem key={x} onClick={() => { void moveLead(l, x); close(); }}>
                                {statusLabel(x)}
                              </MenuItem>
                            ))}
                          </div>
                        )}
                      </DropdownMenu>
                    </div>
                    <p className="mt-1 text-[11px] text-muted" dir="ltr">{l.phone}</p>
                    <div className="mt-1.5 flex items-center justify-between">
                      <span className="text-[10px] text-muted">{l.sourceName}</span>
                      <Badge bg={LEAD_STATUS_COLORS[s].bg} text={LEAD_STATUS_COLORS[s].text}>{statusLabel(s)}</Badge>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      <CreateLeadModal
        open={showCreate}
        onClose={() => setShowCreate(false)}
        locale={locale}
        projects={projects.data?.items ?? []}
        onCreated={() => { reload(); kanban.reload(); }}
      />

      <Modal open={importResult !== null} onClose={() => setImportResult(null)} title={t('leads.importResult')}>
        {importResult && (
          <div className="flex flex-col gap-3 text-sm">
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg bg-primary-soft p-3">
                <p className="kpi-number !text-xl text-primary">{importResult.created}</p>
                <p className="text-xs text-muted">{t('leads.imported')}</p>
              </div>
              <div className="rounded-lg bg-base p-3">
                <p className="kpi-number !text-xl">{importResult.skippedDuplicates}</p>
                <p className="text-xs text-muted">{t('leads.duplicatesSkipped')}</p>
              </div>
              <div className="rounded-lg bg-red-50 p-3">
                <p className="kpi-number !text-xl text-danger">{importResult.failed}</p>
                <p className="text-xs text-muted">{t('leads.failed')}</p>
              </div>
            </div>
            {(importResult.errors ?? []).length > 0 && (
              <ul className="max-h-40 overflow-y-auto rounded-lg border border-line p-2 text-xs text-danger">
                {importResult.errors!.map((e) => (
                  <li key={e.row}>#{e.row}: {e.error}</li>
                ))}
              </ul>
            )}
            <Button variant="secondary" onClick={() => setImportResult(null)}>{t('common.close')}</Button>
          </div>
        )}
      </Modal>

      <DuplicatesDrawer open={showDupes} onClose={() => setShowDupes(false)} locale={locale} onMerged={() => { reload(); kanban.reload(); }} />
    </div>
  );
}

/* ----------------------------- create modal ------------------------------ */

function CreateLeadModal({
  open,
  onClose,
  locale,
  projects,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  locale: Locale;
  projects: ProjectDto[];
  onCreated: () => void;
}) {
  const t = getT(locale);
  const toast = useToast();
  const [form, setForm] = useState({
    fullName: '', phone: '', email: '', budgetEgp: '', preferredLocation: '',
    preferredUnitType: '', projectId: '', sourceKey: 'manual', priority: 'MEDIUM', notes: '',
  });
  const [loading, setLoading] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async () => {
    setLoading(true);
    try {
      await apiPost('/leads', {
        ...form,
        budgetEgp: form.budgetEgp ? Number(form.budgetEgp) : null,
        email: form.email || null,
        preferredLocation: form.preferredLocation || null,
        preferredUnitType: form.preferredUnitType || null,
        projectId: form.projectId || null,
      });
      toast.success(t('leads.created'));
      onCreated();
      onClose();
      setForm({ fullName: '', phone: '', email: '', budgetEgp: '', preferredLocation: '', preferredUnitType: '', projectId: '', sourceKey: 'manual', priority: 'MEDIUM', notes: '' });
    } catch (err) {
      const code = errCode(err);
      if (code === 'DUPLICATE_LEAD') toast.error(t('leads.duplicateExists'));
      else if (code === 'INVALID_PHONE') toast.error(t('leads.invalidPhone'));
      else toast.error(t('error.UNEXPECTED'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('leads.create')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
          <Button onClick={() => void submit()} loading={loading}>{t('common.save')}</Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('leads.name')} required className="sm:col-span-2">
          <Input value={form.fullName} onChange={set('fullName')} />
        </Field>
        <Field label={t('auth.phone')} required>
          <Input dir="ltr" value={form.phone} onChange={set('phone')} placeholder="01xxxxxxxxx" />
        </Field>
        <Field label={t('auth.email')}>
          <Input dir="ltr" type="email" value={form.email} onChange={set('email')} />
        </Field>
        <Field label={t('leads.budget')}>
          <Input dir="ltr" inputMode="numeric" value={form.budgetEgp} onChange={set('budgetEgp')} placeholder="EGP" />
        </Field>
        <Field label={t('leads.location')}>
          <Input value={form.preferredLocation} onChange={set('preferredLocation')} />
        </Field>
        <Field label={t('leads.unitType')}>
          <Select value={form.preferredUnitType} onChange={set('preferredUnitType')}>
            <option value="">—</option>
            {UNIT_TYPES.map((u) => <option key={u} value={u}>{t(`unitType.${u}`)}</option>)}
          </Select>
        </Field>
        <Field label={t('leads.project')}>
          <Select value={form.projectId} onChange={set('projectId')}>
            <option value="">—</option>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
        </Field>
        <Field label={t('leads.source')}>
          <Select value={form.sourceKey} onChange={set('sourceKey')}>
            {SOURCE_KEYS.map((s) => <option key={s} value={s}>{t(`source.${s}`)}</option>)}
          </Select>
        </Field>
        <Field label={t('leads.priority')}>
          <Select value={form.priority} onChange={set('priority')}>
            {PRIORITIES.map((p) => <option key={p} value={p}>{t(`priority.${p}`)}</option>)}
          </Select>
        </Field>
        <Field label={t('leads.notes')} className="sm:col-span-2">
          <Textarea value={form.notes} onChange={set('notes')} />
        </Field>
      </div>
    </Modal>
  );
}

/* --------------------------- duplicates drawer ---------------------------- */

interface DupGroup {
  normalizedPhone: string;
  maskedPhone: string;
  leads: Array<{ id: string; fullName: string; status: string; createdAt: string }>;
}

function DuplicatesDrawer({ open, onClose, locale, onMerged }: { open: boolean; onClose: () => void; locale: Locale; onMerged: () => void }) {
  const t = getT(locale);
  const toast = useToast();
  const { data, loading, reload } = useApi<{ groups: DupGroup[] }>(open ? '/leads/duplicates' : null);
  const [merging, setMerging] = useState<string | null>(null);

  const merge = async (group: DupGroup, targetId: string) => {
    const source = group.leads.find((l) => l.id !== targetId);
    if (!source) return;
    setMerging(group.normalizedPhone);
    try {
      await apiPost('/leads/duplicates/merge', { sourceId: source.id, targetId });
      toast.success(t('leads.merged'));
      reload();
      onMerged();
    } catch {
      toast.error(t('error.UNEXPECTED'));
    } finally {
      setMerging(null);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={t('leads.duplicates')} wide>
      {loading ? (
        <div className="flex flex-col gap-3">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-20 rounded-lg" />)}</div>
      ) : (data?.groups ?? []).length === 0 ? (
        <EmptyState title={t('leads.noDuplicates')} />
      ) : (
        <div className="flex flex-col gap-3">
          {data!.groups.map((g) => (
            <div key={g.normalizedPhone} className="rounded-xl border border-line p-3">
              <p className="mb-2 text-xs font-semibold text-muted" dir="ltr">{g.maskedPhone}</p>
              <div className="flex flex-col gap-2">
                {g.leads.map((l) => (
                  <div key={l.id} className="flex items-center justify-between gap-2 rounded-lg border border-line px-3 py-2">
                    <div>
                      <p className="text-sm font-medium text-ink">{l.fullName}</p>
                      <p className="text-xs text-muted">{t(`lead.status.${l.status}`)} · {formatDate(l.createdAt, locale)}</p>
                    </div>
                    <Button
                      size="sm"
                      variant="secondary"
                      loading={merging === g.normalizedPhone}
                      disabled={g.leads.length < 2}
                      onClick={() => void merge(g, l.id)}
                    >
                      {t('leads.keepThis')}
                    </Button>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}
