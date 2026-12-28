'use client';

/**
 * Projects — real-estate inventory cards with availability stats,
 * creation/editing and per-project unit management.
 */
import { useState } from 'react';
import { apiDelete, apiPatch, apiPost } from '@/lib/api';
import { getT, type Locale } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { useApi } from '@/lib/useApi';
import { egp, formatDate, formatNumber } from '@/lib/format';
import { UNIT_STATUSES, UNIT_STATUS_COLORS, UNIT_TYPES, type UnitStatus } from '@/lib/constants';
import type { Paginated, ProjectDto, UnitDto } from '@/lib/types';
import { Button, Card, EmptyState, ErrorState, Field, Input, Select, Skeleton, StatusBadge, Textarea } from '@/components/ui/primitives';
import { ConfirmDialog, Modal, useToast } from '@/components/ui/overlays';
import { DataTable, type Column } from '@/components/ui/table';

export default function ProjectsPage({ params }: { params: { locale: string } }) {
  const locale: Locale = params.locale === 'en' ? 'en' : 'ar';
  const t = getT(locale);
  const toast = useToast();
  const { can } = useSession();
  const { data, loading, error, reload } = useApi<{ items: ProjectDto[] }>('/projects');

  const [editing, setEditing] = useState<ProjectDto | 'new' | null>(null);
  const [deleting, setDeleting] = useState<ProjectDto | null>(null);
  const [openUnits, setOpenUnits] = useState<string | null>(null);

  if (error) return <ErrorState message={t('error.UNEXPECTED')} onRetry={reload} />;

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-ink">{t('projects.title')}</h1>
          <p className="mt-0.5 text-xs text-muted">{t('projects.subtitle')}</p>
 </div>
        {can('projects.manage') && <Button size="sm" onClick={() => setEditing('new')}>+ {t('projects.create')}</Button>}
      </header>

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-48 rounded-xl" />)}</div>
      ) : (data?.items ?? []).length === 0 ? (
        <Card><EmptyState title={t('projects.empty')} hint={t('projects.emptyHint')} /></Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {data!.items.map((p) => (
            <Card key={p.id} className="flex flex-col">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-ink">{p.name}</h2>
                  <p className="text-xs text-muted">{p.developer ?? '—'} · {p.location ?? '—'}</p>
                </div>
                {can('projects.manage') && (
                  <div className="flex shrink-0 gap-1">
                    <Button variant="ghost" size="sm" onClick={() => setEditing(p)}>✎</Button>
                    <Button variant="ghost" size="sm" onClick={() => setDeleting(p)}>✕</Button>
                  </div>
                )}
              </div>
              <div className="mt-3 grid grid-cols-4 gap-2 text-center">
                {UNIT_STATUSES.map((s) => (
                  <div key={s} className="rounded-lg p-2" style={{ backgroundColor: UNIT_STATUS_COLORS[s].bg }}>
                    <p className="text-sm font-bold tabular-nums" style={{ color: UNIT_STATUS_COLORS[s].text }}>{p[s] ?? 0}</p>
                    <p className="text-[10px] text-muted">{t(`unitStatus.${s}`)}</p>
                  </div>
                ))}
              </div>
              <div className="mt-3 flex items-center justify-between text-xs text-muted">
                <span>{t('projects.delivery')}: {p.deliveryDate ? formatDate(p.deliveryDate, locale) : '—'}</span>
                <span className="tabular-nums">{formatNumber(p.unitsTotal ?? 0, locale)} {t('projects.units')}</span>
              </div>
              <Button variant="secondary" size="sm" className="mt-3 w-full" onClick={() => setOpenUnits(p.id)}>
                {t('projects.manageUnits')}
              </Button>
            </Card>
          ))}
        </div>
      )}

      <ProjectModal
        project={editing === 'new' ? null : editing}
        open={editing !== null}
        onClose={() => setEditing(null)}
        locale={locale}
        onSaved={reload}
      />
      <ConfirmDialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        onConfirm={async () => {
          if (deleting) {
            try {
              await apiDelete(`/projects/${deleting.id}`);
              toast.success(t('common.deleted'));
              reload();
            } catch {
              toast.error(t('error.UNEXPECTED'));
            }
            setDeleting(null);
          }
        }}
        title={t('projects.deleteTitle')}
        message={t('projects.deleteConfirm')}
        confirmLabel={t('common.delete')}
        cancelLabel={t('common.cancel')}
        danger
      />

      <UnitsDrawer
        projectId={openUnits}
        onClose={() => setOpenUnits(null)}
        locale={locale}
        onMutated={reload}
      />
    </div>
  );
}

/* ------------------------------ project modal ------------------------------ */

function ProjectModal({
  project,
  open,
  onClose,
  locale,
  onSaved,
}: {
  project: ProjectDto | null;
  open: boolean;
  onClose: () => void;
  locale: Locale;
  onSaved: () => void;
}) {
  const t = getT(locale);
  const toast = useToast();
  const [form, setForm] = useState({ name: '', developer: '', location: '', description: '', deliveryDate: '' });
  const [loading, setLoading] = useState(false);
  const [hydratedFor, setHydratedFor] = useState<string | null>(null);

  if (project && hydratedFor !== project.id) {
    setHydratedFor(project.id);
    setForm({
      name: project.name,
      developer: project.developer ?? '',
      location: project.location ?? '',
      description: project.description ?? '',
      deliveryDate: project.deliveryDate ? project.deliveryDate.slice(0, 10) : '',
    });
  }
  if (!project && hydratedFor !== 'new') {
    setHydratedFor('new');
    setForm({ name: '', developer: '', location: '', description: '', deliveryDate: '' });
  }

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async () => {
    if (!form.name) return;
    setLoading(true);
    try {
      const body = {
        name: form.name,
        developer: form.developer || null,
        location: form.location || null,
        description: form.description || null,
        deliveryDate: form.deliveryDate || null,
      };
      if (project) await apiPatch(`/projects/${project.id}`, body);
      else await apiPost('/projects', body);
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
      title={project ? t('projects.edit') : t('projects.create')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
          <Button onClick={() => void submit()} loading={loading}>{t('common.save')}</Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('projects.name')} required className="sm:col-span-2"><Input value={form.name} onChange={set('name')} /></Field>
        <Field label={t('projects.developer')}><Input value={form.developer} onChange={set('developer')} /></Field>
        <Field label={t('projects.location')}><Input value={form.location} onChange={set('location')} /></Field>
        <Field label={t('projects.delivery')}><Input type="date" value={form.deliveryDate} onChange={set('deliveryDate')} /></Field>
        <Field label={t('projects.description')} className="sm:col-span-2"><Textarea value={form.description} onChange={set('description')} /></Field>
      </div>
    </Modal>
  );
}

/* ------------------------------- units drawer ------------------------------ */

function UnitsDrawer({ projectId, onClose, locale, onMutated }: { projectId: string | null; onClose: () => void; locale: Locale; onMutated: () => void }) {
  const t = getT(locale);
  const toast = useToast();
  const { can } = useSession();
  const { data, loading, error, reload } = useApi<Paginated<UnitDto> & { usage?: { used: number; limit: number; unlimited: boolean; remaining: number | null } }>(
    projectId ? `/units?projectId=${projectId}&pageSize=100` : null,
  );
  const [showCreate, setShowCreate] = useState(false);

  const reserve = async (unit: UnitDto, hold: boolean) => {
    const leadName = window.prompt(hold ? t('units.holdFor') : t('units.reserveFor'));
    if (!leadName) return;
    try {
      const leads = await import('@/lib/api').then((m) => m.apiGet<Paginated<{ id: string; fullName: string }>>(`/leads?q=${encodeURIComponent(leadName)}&pageSize=10`));
      const lead = leads.items.find((l) => l.fullName.includes(leadName));
      if (!lead) {
        toast.error(t('units.leadNotFound'));
        return;
      }
      await apiPost(`/units/${unit.id}/reserve`, { leadId: lead.id, hold });
      toast.success(t('units.reserved'));
      reload();
      onMutated();
    } catch {
      toast.error(t('error.UNEXPECTED'));
    }
  };

  const columns: Column<UnitDto>[] = [
    { key: 'code', label: t('units.code'), render: (u) => <span className="font-medium text-ink">{u.code}</span> },
    { key: 'type', label: t('units.type'), hideOnMobile: true, render: (u) => t(`unitType.${u.type}`) },
    { key: 'areaSqm', label: t('units.area'), hideOnMobile: true, render: (u) => <span className="tabular-nums">{u.areaSqm ? `${u.areaSqm} m²` : '—'}</span> },
    { key: 'bedrooms', label: t('units.beds'), hideOnMobile: true, render: (u) => <span className="tabular-nums">{u.bedrooms ?? '—'}</span> },
    { key: 'priceEgp', label: t('units.price'), render: (u) => <span className="font-semibold tabular-nums text-primary">{egp(u.priceEgp, locale)}</span> },
    { key: 'status', label: t('units.status'), render: (u) => <StatusBadge label={t(`unitStatus.${u.status}`)} palette={UNIT_STATUS_COLORS[u.status]} /> },
    ...(can('units.reserve')
      ? [{
          key: 'actions',
          label: '',
          render: (u: UnitDto) =>
            u.status === 'AVAILABLE' ? (
              <div className="flex gap-1">
                <Button variant="secondary" size="sm" onClick={() => void reserve(u, false)}>{t('units.reserve')}</Button>
                <Button variant="ghost" size="sm" onClick={() => void reserve(u, true)}>{t('units.hold')}</Button>
              </div>
            ) : null,
        } as Column<UnitDto>]
      : []),
  ];

  return (
    <Modal open={projectId !== null} onClose={onClose} title={t('projects.unitsTitle')} wide>
      {error ? (
        <ErrorState message={t('error.UNEXPECTED')} onRetry={reload} />
      ) : (
        <>
          {data?.usage && (
            <div className="mb-3 rounded-lg border border-line bg-base px-3 py-2 text-xs text-muted">
              {t('units.quota')}: <strong className="tabular-nums text-ink">{data.usage.used}</strong> / {data.usage.unlimited ? t('units.unlimited') : data.usage.limit}
              {data.usage.remaining !== null && <span> ({t('units.remaining')}: {data.usage.remaining})</span>}
            </div>
          )}
          <DataTable
            columns={columns}
            rows={data?.items ?? []}
            rowKey={(u) => u.id}
            loading={loading}
            empty={{ title: t('units.empty') }}
          />
        </>
      )}
      {can('units.manage') && (
        <div className="mt-4 flex justify-end">
          <Button size="sm" onClick={() => setShowCreate(true)}>+ {t('units.create')}</Button>
        </div>
      )}
      <CreateUnitModal
        open={showCreate}
        onClose={() => setShowCreate(false)}
        locale={locale}
        projectId={projectId}
        onCreated={() => { reload(); onMutated(); }}
      />
    </Modal>
  );
}

function CreateUnitModal({ open, onClose, locale, projectId, onCreated }: { open: boolean; onClose: () => void; locale: Locale; projectId: string | null; onCreated: () => void }) {
  const t = getT(locale);
  const toast = useToast();
  const [form, setForm] = useState({ code: '', type: 'APARTMENT', priceEgp: '', areaSqm: '', bedrooms: '', bathrooms: '', building: '', floor: '', downPaymentEgp: '' });
  const [loading, setLoading] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async () => {
    if (!projectId || !form.code || !form.priceEgp) return;
    setLoading(true);
    try {
      await apiPost('/units', {
        projectId,
        code: form.code,
        type: form.type,
        priceEgp: Number(form.priceEgp),
        areaSqm: form.areaSqm ? Number(form.areaSqm) : null,
        bedrooms: form.bedrooms ? Number(form.bedrooms) : null,
        bathrooms: form.bathrooms ? Number(form.bathrooms) : null,
        building: form.building || null,
        floor: form.floor || null,
        downPaymentEgp: form.downPaymentEgp ? Number(form.downPaymentEgp) : null,
      });
      toast.success(t('units.created'));
      onCreated();
      onClose();
      setForm({ code: '', type: 'APARTMENT', priceEgp: '', areaSqm: '', bedrooms: '', bathrooms: '', building: '', floor: '', downPaymentEgp: '' });
    } catch (err) {
      const code = (err as { code?: string }).code ?? '';
      toast.error(code === 'UNIT_QUOTA_EXCEEDED' ? t('units.quotaExceeded') : t('error.UNEXPECTED'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('units.create')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
          <Button onClick={() => void submit()} loading={loading}>{t('common.save')}</Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('units.code')} required><Input value={form.code} onChange={set('code')} /></Field>
        <Field label={t('units.type')}>
          <Select value={form.type} onChange={set('type')}>{UNIT_TYPES.map((x) => <option key={x} value={x}>{t(`unitType.${x}`)}</option>)}</Select>
        </Field>
        <Field label={t('units.price')} required><Input dir="ltr" inputMode="numeric" value={form.priceEgp} onChange={set('priceEgp')} /></Field>
        <Field label={t('units.downPayment')}><Input dir="ltr" inputMode="numeric" value={form.downPaymentEgp} onChange={set('downPaymentEgp')} /></Field>
        <Field label={t('units.area')}><Input dir="ltr" inputMode="numeric" value={form.areaSqm} onChange={set('areaSqm')} /></Field>
        <Field label={t('units.beds')}><Input dir="ltr" inputMode="numeric" value={form.bedrooms} onChange={set('bedrooms')} /></Field>
        <Field label={t('units.building')}><Input value={form.building} onChange={set('building')} /></Field>
        <Field label={t('units.floor')}><Input value={form.floor} onChange={set('floor')} /></Field>
      </div>
    </Modal>
  );
}
