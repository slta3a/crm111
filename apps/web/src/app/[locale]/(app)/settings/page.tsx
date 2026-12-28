'use client';

/**
 * Settings — company profile & branding, smart distribution configuration,
 * security (password change + 2FA), notification preferences.
 */
import { useState } from 'react';
import { apiPatch, apiPost } from '@/lib/api';
import { getT, type Locale } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { useApi } from '@/lib/useApi';
import type { TeamUser } from '@/lib/types';
import { Button, Card, Field, Input, Select, Skeleton } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/overlays';

interface DistributionConfig {
  isEnabled: boolean;
  strategy: 'ROUND_ROBIN' | 'WEIGHTED';
  scheduleCron: string;
  respectQuotas: boolean;
  slaHours: number | null;
  quotas: Array<{ userId: string; userName: string; dailyQuota: number; weight: number; isActive: boolean }>;
}

const TABS = ['company', 'distribution', 'security', 'notifications'] as const;
type Tab = (typeof TABS)[number];

export default function SettingsPage({ params }: { params: { locale: string } }) {
  const locale: Locale = params.locale === 'en' ? 'en' : 'ar';
  const t = getT(locale);
  const { can } = useSession();
  const [tab, setTab] = useState<Tab>('company');

  return (
    <div className="flex flex-col gap-4">
      <header>
        <h1 className="text-xl font-bold text-ink">{t('settings.title')}</h1>
        <p className="mt-0.5 text-xs text-muted">{t('settings.subtitle')}</p>
      </header>

      <div className="flex gap-1.5 overflow-x-auto">
        {TABS.map((x) => (
          <button
            key={x}
            onClick={() => setTab(x)}
            className={`h-9 shrink-0 rounded-lg px-4 text-xs font-medium transition-colors ${
              tab === x ? 'bg-primary text-white' : 'border border-line bg-card text-muted hover:text-ink'
            }`}
          >
            {t(`settings.tab.${x}`)}
          </button>
        ))}
      </div>

      {tab === 'company' && (can('settings.manage') ? <CompanyTab locale={locale} /> : <p className="py-8 text-center text-xs text-muted">{t('settings.adminOnly')}</p>)}
      {tab === 'distribution' && (can('settings.manage') ? <DistributionTab locale={locale} /> : <p className="py-8 text-center text-xs text-muted">{t('settings.adminOnly')}</p>)}
      {tab === 'security' && <SecurityTab locale={locale} />}
      {tab === 'notifications' && <NotificationsTab locale={locale} />}
    </div>
  );
}

/* ------------------------------ company tab ------------------------------ */

function CompanyTab({ locale }: { locale: Locale }) {
  const t = getT(locale);
  const toast = useToast();
  const { refresh } = useSession();
  const { data, loading } = useApi<{ id: string; name: string; locale: string; timezone: string; brandColor: string; logoPath: string | null } & { storage?: unknown }>('/tenants/me');
  const [form, setForm] = useState<{ name: string; locale: string; brandColor: string } | null>(null);
  const [saving, setSaving] = useState(false);

  if (loading || !data) return <Skeleton className="h-64 rounded-xl" />;
  const current = form ?? { name: data.name, locale: data.locale, brandColor: data.brandColor ?? '#0F766E' };

  const save = async () => {
    setSaving(true);
    try {
      await apiPatch('/tenants/me', current);
      toast.success(t('common.saved'));
      await refresh();
    } catch {
      toast.error(t('error.UNEXPECTED'));
    } finally {
      setSaving(false);
    }
  };

  const uploadLogo = async (file: File) => {
    try {
      const fd = new FormData();
      fd.append('file', file);
      await apiPost('/tenants/me/logo', fd);
      toast.success(t('common.saved'));
    } catch (err) {
      const code = (err as { code?: string }).code ?? '';
      toast.error(code === 'INVALID_FILE_TYPE' ? t('billing.invalidFile') : t('error.UNEXPECTED'));
    }
  };

  return (
    <Card title={t('settings.company')}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('settings.companyName')}><Input value={current.name} onChange={(e) => setForm({ ...current, name: e.target.value })} /></Field>
        <Field label={t('settings.language')}>
          <Select value={current.locale} onChange={(e) => setForm({ ...current, locale: e.target.value })}>
            <option value="ar">العربية</option>
            <option value="en">English</option>
          </Select>
        </Field>
        <Field label={t('settings.brandColor')}>
          <input
            type="color"
            value={current.brandColor}
            onChange={(e) => setForm({ ...current, brandColor: e.target.value })}
            className="h-10 w-20 cursor-pointer rounded-lg border border-line bg-card p-1"
          />
        </Field>
        <div>
          <p className="mb-1.5 text-xs font-medium text-muted">{t('settings.logo')}</p>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp,image/svg+xml"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) void uploadLogo(f); e.target.value = ''; }}
            className="w-full rounded-lg border border-line bg-card px-3 py-2 text-xs"
          />
        </div>
      </div>
      <Button className="mt-4" onClick={() => void save()} loading={saving}>{t('common.save')}</Button>
    </Card>
  );
}

/* ---------------------------- distribution tab ---------------------------- */

function DistributionTab({ locale }: { locale: Locale }) {
  const t = getT(locale);
  const toast = useToast();
  const { data, loading, reload } = useApi<DistributionConfig>('/tenants/me/distribution');
  const team = useApi<{ items: TeamUser[] }>('/users');
  const [saving, setSaving] = useState(false);
  const [local, setLocal] = useState<DistributionConfig | null>(null);

  if (loading || !data) return <Skeleton className="h-72 rounded-xl" />;
  const cfg = local ?? data;
  const salesTeam = (team.data?.items ?? []).filter((u) => u.role === 'SALES' && u.status === 'ACTIVE');
  const quotaFor = (userId: string) => cfg.quotas.find((q) => q.userId === userId);

  const updateQuota = (userId: string, patch: Partial<{ dailyQuota: number; weight: number; isActive: boolean }>) => {
    setLocal((prev) => {
      const base = prev ?? cfg;
      const quotas = base.quotas.filter((q) => salesTeam.some((s) => s.id === q.userId));
      const existing = quotas.find((q) => q.userId === userId);
      if (existing) Object.assign(existing, patch);
      else quotas.push({ userId, userName: salesTeam.find((s) => s.id === userId)?.fullName ?? '', dailyQuota: patch.dailyQuota ?? 10, weight: patch.weight ?? 1, isActive: patch.isActive ?? true });
      return { ...base, quotas };
    });
  };

  const save = async () => {
    setSaving(true);
    try {
      await apiPatch('/tenants/me/distribution', {
        isEnabled: cfg.isEnabled,
        strategy: cfg.strategy,
        respectQuotas: cfg.respectQuotas,
        slaHours: cfg.slaHours,
        quotas: cfg.quotas.map((q) => ({ userId: q.userId, dailyQuota: q.dailyQuota, weight: q.weight, isActive: q.isActive })),
      });
      toast.success(t('common.saved'));
      reload();
      setLocal(null);
    } catch {
      toast.error(t('error.UNEXPECTED'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card title={t('settings.distribution')}>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex cursor-pointer items-center gap-2 text-sm text-ink">
          <input type="checkbox" checked={cfg.isEnabled} onChange={(e) => setLocal({ ...cfg, isEnabled: e.target.checked })} className="h-4 w-4 accent-[#0F766E]" />
          {t('dist.enable')}
        </label>
        <Field label={t('dist.strategy')}>
          <Select value={cfg.strategy} onChange={(e) => setLocal({ ...cfg, strategy: e.target.value as 'ROUND_ROBIN' | 'WEIGHTED' })}>
            <option value="ROUND_ROBIN">{t('dist.roundRobin')}</option>
            <option value="WEIGHTED">{t('dist.weighted')}</option>
          </Select>
        </Field>
        <Field label={t('dist.slaHours')}>
          <Input
            dir="ltr"
            inputMode="numeric"
            value={cfg.slaHours ?? ''}
            placeholder="24"
            onChange={(e) => setLocal({ ...cfg, slaHours: e.target.value ? Number(e.target.value.replace(/\D/g, '')) : null })}
          />
        </Field>
        <label className="flex cursor-pointer items-center gap-2 text-sm text-ink">
          <input type="checkbox" checked={cfg.respectQuotas} onChange={(e) => setLocal({ ...cfg, respectQuotas: e.target.checked })} className="h-4 w-4 accent-[#0F766E]" />
          {t('dist.respectQuotas')}
        </label>
      </div>

      <h3 className="mb-2 mt-5 text-xs font-bold text-ink">{t('dist.quotas')}</h3>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[480px] text-sm">
          <thead>
            <tr className="border-b border-line text-xs text-muted">
              <th className="px-2 py-2 text-start font-medium">{t('team.name')}</th>
              <th className="px-2 py-2 text-start font-medium">{t('dist.dailyQuota')}</th>
              <th className="px-2 py-2 text-start font-medium">{t('dist.weight')}</th>
              <th className="px-2 py-2 text-start font-medium">{t('team.status')}</th>
            </tr>
          </thead>
          <tbody>
            {salesTeam.map((u) => {
              const q = quotaFor(u.id);
              return (
                <tr key={u.id} className="border-b border-line/60">
                  <td className="px-2 py-2.5 text-ink">{u.fullName}</td>
                  <td className="px-2 py-2.5">
                    <Input
                      dir="ltr"
                      inputMode="numeric"
                      className="h-8 w-20 py-0 text-xs"
                      value={q?.dailyQuota ?? 10}
                      onChange={(e) => updateQuota(u.id, { dailyQuota: Number(e.target.value.replace(/\D/g, '')) || 0 })}
                    />
                  </td>
                  <td className="px-2 py-2.5">
                    <Input
                      dir="ltr"
                      inputMode="numeric"
                      className="h-8 w-20 py-0 text-xs"
                      value={q?.weight ?? 1}
                      onChange={(e) => updateQuota(u.id, { weight: Number(e.target.value.replace(/\D/g, '')) || 0 })}
                    />
                  </td>
                  <td className="px-2 py-2.5">
                    <label className="flex cursor-pointer items-center gap-2 text-xs text-muted">
                      <input
                        type="checkbox"
                        checked={q?.isActive ?? true}
                        onChange={(e) => updateQuota(u.id, { isActive: e.target.checked })}
                        className="h-3.5 w-3.5 accent-[#0F766E]"
                      />
                      {q?.isActive ?? true ? t('team.st.ACTIVE') : t('team.st.INACTIVE')}
                    </label>
                  </td>
                </tr>
              );
            })}
            {salesTeam.length === 0 && (
              <tr><td colSpan={4} className="py-6 text-center text-xs text-muted">{t('common.noData')}</td></tr>
            )}
          </tbody>
        </table>
      </div>

      <Button className="mt-4" onClick={() => void save()} loading={saving}>{t('common.save')}</Button>
    </Card>
  );
}

/* ------------------------------ security tab ------------------------------ */

function SecurityTab({ locale }: { locale: Locale }) {
  const t = getT(locale);
  const toast = useToast();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [saving, setSaving] = useState(false);
  const [qr, setQr] = useState<{ qrDataUrl: string } | null>(null);
  const [code, setCode] = useState('');
  const { me, refresh } = useSession();

  const changePassword = async () => {
    if (next.length < 10 || next !== confirmPwd) {
      toast.error(t('auth.passwordHint'));
      return;
    }
    setSaving(true);
    try {
      await apiPost('/auth/password/change', { currentPassword: current, newPassword: next });
      toast.success(t('settings.passwordChanged'));
      setCurrent(''); setNext(''); setConfirmPwd('');
    } catch (err) {
      toast.error((err as { code?: string }).code === 'CURRENT_PASSWORD_INVALID' ? t('settings.wrongPassword') : t('error.UNEXPECTED'));
    } finally {
      setSaving(false);
    }
  };

  const setup2fa = async () => {
    try {
      const res = await apiPost<{ qrDataUrl: string }>('/auth/2fa/setup');
      setQr(res);
    } catch {
      toast.error(t('error.UNEXPECTED'));
    }
  };

  const enable2fa = async () => {
    if (!code) return;
    try {
      const res = await apiPost<{ enabled: boolean; error?: string }>('/auth/2fa/enable', { code });
      if (res.enabled) {
        toast.success(t('settings.twofaEnabled'));
        setQr(null);
        setCode('');
        await refresh();
      } else {
        toast.error(res.error === 'INVALID_CODE' ? t('auth.invalidCode') : t('error.UNEXPECTED'));
      }
    } catch {
      toast.error(t('error.UNEXPECTED'));
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <Card title={t('settings.changePassword')}>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label={t('settings.currentPassword')}><Input dir="ltr" type="password" value={current} onChange={(e) => setCurrent(e.target.value)} /></Field>
          <Field label={t('auth.newPassword')}><Input dir="ltr" type="password" value={next} onChange={(e) => setNext(e.target.value)} /></Field>
          <Field label={t('auth.confirmPassword')}><Input dir="ltr" type="password" value={confirmPwd} onChange={(e) => setConfirmPwd(e.target.value)} /></Field>
        </div>
        <p className="mt-2 text-[11px] text-muted">{t('settings.passwordNote')}</p>
        <Button className="mt-3" onClick={() => void changePassword()} loading={saving}>{t('common.save')}</Button>
      </Card>

      <Card title={t('settings.twofa')}>
        {me?.user.mfaEnabled ? (
          <p className="rounded-lg bg-primary-soft px-3 py-2 text-xs text-success">✓ {t('settings.twofaOn')}</p>
        ) : qr ? (
          <div className="flex flex-col items-start gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={qr.qrDataUrl} alt="TOTP QR" className="h-48 w-48 rounded-lg border border-line" />
            <Field label={t('auth.code')}>
              <Input dir="ltr" inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
            </Field>
            <Button onClick={() => void enable2fa()}>{t('settings.twofaConfirm')}</Button>
          </div>
        ) : (
          <div>
            <p className="mb-3 text-xs text-muted">{t('settings.twofaHint')}</p>
            <Button variant="secondary" onClick={() => void setup2fa()}>{t('settings.twofaStart')}</Button>
          </div>
        )}
      </Card>
    </div>
  );
}

/* ---------------------------- notifications tab --------------------------- */

function NotificationsTab({ locale }: { locale: Locale }) {
  const t = getT(locale);
  const toast = useToast();
  const { data, loading } = useApi<{ taskReminders: boolean; leadAssigned: boolean; dailyDigest: boolean; email: boolean }>('/tenants/me/notifications');
  const [saving, setSaving] = useState(false);

  if (loading || !data) return <Skeleton className="h-48 rounded-xl" />;

  const save = async (prefs: typeof data) => {
    setSaving(true);
    try {
      await apiPatch('/tenants/me/notifications', prefs);
      toast.success(t('common.saved'));
    } catch {
      toast.error(t('error.UNEXPECTED'));
    } finally {
      setSaving(false);
    }
  };

  const rows: Array<[keyof typeof data, string]> = [
    ['taskReminders', t('settings.nTaskReminders')],
    ['leadAssigned', t('settings.nLeadAssigned')],
    ['dailyDigest', t('settings.nDailyDigest')],
  ];

  return (
    <Card title={t('settings.notifications')}>
      <div className="flex flex-col gap-3">
        {rows.map(([key, label]) => (
          <label key={key} className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-line px-3 py-2.5 text-sm text-ink">
            {label}
            <input
              type="checkbox"
              checked={data[key]}
              disabled={saving}
              onChange={(e) => void save({ ...data, [key]: e.target.checked })}
              className="h-4 w-4 accent-[#0F766E]"
            />
          </label>
        ))}
        <p className="text-[11px] text-muted">{t('settings.emailPending')}</p>
      </div>
    </Card>
  );
}
