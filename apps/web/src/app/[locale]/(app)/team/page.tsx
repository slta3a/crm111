'use client';

/**
 * Team & roles — employee management (managers see their team, admins the
 * whole company), performance, WhatsApp connection status.
 */
import { useState } from 'react';
import { apiDelete, apiPatch, apiPost } from '@/lib/api';
import { getT, type Locale } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { useApi } from '@/lib/useApi';
import { formatDate } from '@/lib/format';
import { ROLES } from '@/lib/constants';
import type { TeamUser } from '@/lib/types';
import { Badge, Button, Card, ErrorState, Field, Input, Select, StatusBadge } from '@/components/ui/primitives';
import { DataTable, type Column } from '@/components/ui/table';
import { ConfirmDialog, Modal, useToast } from '@/components/ui/overlays';

const ROLE_COLORS: Record<string, { bg: string; text: string }> = {
  COMPANY_ADMIN: { bg: '#EFF6FF', text: '#1D4ED8' },
  MANAGER: { bg: '#F0FDFA', text: '#0F766E' },
  SALES: { bg: '#F8FAFC', text: '#64748B' },
};

export default function TeamPage({ params }: { params: { locale: string } }) {
  const locale: Locale = params.locale === 'en' ? 'en' : 'ar';
  const t = getT(locale);
  const toast = useToast();
  const { can, me } = useSession();
  const { data, loading, error, reload } = useApi<{ items: TeamUser[] }>('/users');

  const [showCreate, setShowCreate] = useState(false);
  const [confirmToggle, setConfirmToggle] = useState<TeamUser | null>(null);

  const setStatus = async (user: TeamUser, status: 'ACTIVE' | 'INACTIVE') => {
    try {
      await apiPatch(`/users/${user.id}`, { status });
      toast.success(status === 'ACTIVE' ? t('team.activated') : t('team.deactivated'));
      reload();
    } catch {
      toast.error(t('error.UNEXPECTED'));
    }
    setConfirmToggle(null);
  };

  if (error) return <ErrorState message={t('error.UNEXPECTED')} onRetry={reload} />;

  const columns: Column<TeamUser>[] = [
    {
      key: 'fullName',
      label: t('team.name'),
      render: (u) => (
        <div>
          <p className="font-medium text-ink">{u.fullName}</p>
          <p className="text-xs text-muted" dir="ltr">{u.email}</p>
        </div>
      ),
    },
    { key: 'role', label: t('team.role'), render: (u) => <StatusBadge label={t(`role.${u.role}`)} palette={ROLE_COLORS[u.role]} /> },
    { key: 'managerName', label: t('team.manager'), hideOnMobile: true, render: (u) => <span className="text-muted">{u.managerName ?? '—'}</span> },
    { key: 'mfaEnabled', label: '2FA', hideOnMobile: true, render: (u) => <Badge bg={u.mfaEnabled ? '#ECFDF5' : '#F8FAFC'} text={u.mfaEnabled ? '#047857' : '#64748B'}>{u.mfaEnabled ? '✓' : '—'}</Badge> },
    { key: 'status', label: t('team.status'), render: (u) => <Badge bg={u.status === 'ACTIVE' ? '#ECFDF5' : '#F8FAFC'} text={u.status === 'ACTIVE' ? '#047857' : '#64748B'}>{t(`team.st.${u.status}`)}</Badge> },
    { key: 'createdAt', label: t('leads.createdAt'), hideOnMobile: true, render: (u) => <span className="text-xs text-muted tabular-nums">{formatDate(u.createdAt, locale)}</span> },
    ...(can('team.manage') || can('team.create.sales')
      ? [{
          key: 'actions',
          label: '',
          render: (u: TeamUser) =>
            u.id === me?.user.id ? null : (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setConfirmToggle(u)}
              >
                {u.status === 'ACTIVE' ? t('team.deactivate') : t('team.activate')}
              </Button>
            ),
        } as Column<TeamUser>]
      : []),
  ];

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-ink">{t('team.title')}</h1>
          <p className="mt-0.5 text-xs text-muted">{t('team.subtitle')}</p>
        </div>
        {can('team.create.sales') && <Button size="sm" onClick={() => setShowCreate(true)}>+ {t('team.create')}</Button>}
      </header>

      <Card className="overflow-hidden">
        <DataTable
          columns={columns}
          rows={data?.items ?? []}
          rowKey={(u) => u.id}
          loading={loading}
          empty={{ title: t('team.empty') }}
        />
      </Card>

      <CreateUserModal
        open={showCreate}
        onClose={() => setShowCreate(false)}
        locale={locale}
        managers={(data?.items ?? []).filter((u) => u.role === 'MANAGER' && u.status === 'ACTIVE')}
        onCreated={reload}
      />

      <ConfirmDialog
        open={confirmToggle !== null}
        onClose={() => setConfirmToggle(null)}
        onConfirm={() => confirmToggle && void setStatus(confirmToggle, confirmToggle.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE')}
        title={confirmToggle?.status === 'ACTIVE' ? t('team.deactivate') : t('team.activate')}
        message={confirmToggle ? `${confirmToggle.fullName} — ${t('team.toggleConfirm')}` : ''}
        confirmLabel={t('common.confirm')}
        cancelLabel={t('common.cancel')}
      />
    </div>
  );
}

function CreateUserModal({
  open,
  onClose,
  locale,
  managers,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  locale: Locale;
  managers: TeamUser[];
  onCreated: () => void;
}) {
  const t = getT(locale);
  const toast = useToast();
  const { me, can } = useSession();
  const [form, setForm] = useState({ fullName: '', email: '', phone: '', role: 'SALES', managerId: '', password: '' });
  const [loading, setLoading] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async () => {
    if (!form.fullName || !form.email || form.password.length < 10) {
      toast.error(t('pipeline.fillRequired'));
      return;
    }
    setLoading(true);
    try {
      await apiPost('/users', { ...form, phone: form.phone || null, managerId: form.managerId || null });
      toast.success(t('team.created'));
      onCreated();
      onClose();
      setForm({ fullName: '', email: '', phone: '', role: 'SALES', managerId: '', password: '' });
    } catch (err) {
      const code = (err as { code?: string }).code ?? '';
      if (code === 'USER_LIMIT_REACHED') toast.error(t('team.limitReached'));
      else if (code === 'EMAIL_TAKEN') toast.error(t('auth.emailTaken'));
      else if (code === 'VALIDATION_ERROR') toast.error(t('auth.invalidField'));
      else toast.error(t('error.UNEXPECTED'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('team.create')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
          <Button onClick={() => void submit()} loading={loading}>{t('common.save')}</Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('team.name')} required className="sm:col-span-2"><Input value={form.fullName} onChange={set('fullName')} /></Field>
        <Field label={t('auth.email')} required><Input dir="ltr" type="email" value={form.email} onChange={set('email')} /></Field>
        <Field label={t('auth.phone')}><Input dir="ltr" value={form.phone} onChange={set('phone')} placeholder="01xxxxxxxxx" /></Field>
        <Field label={t('team.role')} required>
          <Select value={form.role} onChange={set('role')}>
            {/* managers may only create sales employees (server-enforced) */}
            {(can('team.create.manager') ? ROLES : (['SALES'] as const)).map((r) => (
              <option key={r} value={r}>{t(`role.${r}`)}</option>
            ))}
          </Select>
        </Field>
        {form.role === 'SALES' && (
          <Field label={t('team.manager')}>
            <Select value={form.managerId} onChange={set('managerId')} disabled={me?.user.role === 'MANAGER'}>
              {me?.user.role === 'MANAGER' ? (
                <option value={me.user.id}>{me.user.fullName}</option>
              ) : (
                <>
                  <option value="">—</option>
                  {managers.map((m) => <option key={m.id} value={m.id}>{m.fullName}</option>)}
                </>
              )}
            </Select>
          </Field>
        )}
        <Field label={t('auth.password')} required className="sm:col-span-2">
          <Input dir="ltr" type="password" value={form.password} onChange={set('password')} />
          <span className="mt-1 block text-[11px] text-muted">{t('auth.passwordHint')}</span>
        </Field>
      </div>
    </Modal>
  );
}
