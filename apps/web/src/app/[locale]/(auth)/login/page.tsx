'use client';

/**
 * Login — email/password → optional workspace picker (an email may exist in
 * multiple companies) → optional 2FA code step → dashboard.
 */
import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { z } from 'zod';
import { apiPost, ApiError, errCode } from '@/lib/api';
import { getT, type Locale } from '@/lib/i18n';
import { Button, Field, Input } from '@/components/ui/primitives';

const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});
const CodeSchema = z.string().regex(/^\d{6}$/, '6');

interface Workspace {
  tenantId: string;
  companyName: string;
}

function LoginForm({ locale }: { locale: Locale }) {
  const t = getT(locale);
  const router = useRouter();
  const search = useSearchParams();
  const next = search.get('next') ?? `/${locale}/dashboard`;

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [mfaToken, setMfaToken] = useState('');
  const [workspaces, setWorkspaces] = useState<Workspace[] | null>(null);
  const [workspaceId, setWorkspaceId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setError(null);
    const parsed = LoginSchema.safeParse({ email, password });
    if (!parsed.success) {
      setError(t('auth.invalidEmail'));
      return;
    }
    setLoading(true);
    try {
      const res = await apiPost<{ mfaRequired?: boolean; mfaToken?: string } | Record<string, unknown>>('/auth/login', {
        email,
        password,
        ...(workspaceId ? { workspaceId } : {}),
      });
      if ('mfaRequired' in res && (res as { mfaRequired: boolean }).mfaRequired) {
        setMfaToken((res as { mfaToken: string }).mfaToken);
      } else {
        router.replace(next);
      }
    } catch (err) {
      if (err instanceof ApiError && err.code === 'MULTIPLE_WORKSPACES') {
        const list = (err.details as { workspaces?: Workspace[] } | undefined)?.workspaces ?? [];
        setWorkspaces(list);
        if (list.length === 1) setWorkspaceId(list[0].tenantId);
      } else {
        setError(t(`error.${errCode(err)}`) !== `error.${errCode(err)}` ? t(`error.${errCode(err)}`) : (err as Error).message);
      }
    } finally {
      setLoading(false);
    }
  };

  const submitMfa = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setError(null);
    if (!CodeSchema.safeParse(code).success) {
      setError(t('auth.invalidCode'));
      return;
    }
    setLoading(true);
    try {
      await apiPost('/auth/login/2fa', { mfaToken, code });
      router.replace(next);
    } catch (err) {
      setError(t(`error.${errCode(err)}`) !== `error.${errCode(err)}` ? t(`error.${errCode(err)}`) : (err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  if (mfaToken) {
    return (
      <form onSubmit={submitMfa} className="flex flex-col gap-4">
        <div>
          <h1 className="text-lg font-bold text-ink">{t('auth.twoFactorTitle')}</h1>
          <p className="mt-1 text-xs text-muted">{t('auth.twoFactorHint')}</p>
        </div>
        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-danger" role="alert">{error}</p>}
        <Field label={t('auth.code')} required>
          <Input
            dir="ltr"
            inputMode="numeric"
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
            placeholder="••••••"
            autoFocus
          />
        </Field>
        <Button type="submit" loading={loading} className="w-full">
          {t('common.confirm')}
        </Button>
      </form>
    );
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <div>
        <h1 className="text-lg font-bold text-ink">{t('auth.loginTitle')}</h1>
        <p className="mt-1 text-xs text-muted">{t('auth.loginHint')}</p>
      </div>
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-danger" role="alert">{error}</p>}

      {workspaces && workspaces.length > 0 && (
        <Field label={t('auth.chooseWorkspace')} required>
          <select
            value={workspaceId}
            onChange={(e) => setWorkspaceId(e.target.value)}
            className="w-full cursor-pointer rounded-lg border border-line bg-card px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
          >
            <option value="">{t('auth.selectWorkspace')}</option>
            {workspaces.map((w) => (
              <option key={w.tenantId} value={w.tenantId}>
                {w.companyName}
              </option>
            ))}
          </select>
        </Field>
      )}

      <Field label={t('auth.email')} required>
        <Input dir="ltr" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@company.com" autoComplete="email" />
      </Field>
      <Field label={t('auth.password')} required>
        <Input dir="ltr" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
      </Field>

      <Button type="submit" loading={loading} className="w-full">
        {t('auth.login')}
      </Button>

      <div className="flex items-center justify-between text-xs">
        <Link href={`/${locale}/forgot-password`} className="text-primary hover:underline">
          {t('auth.forgotPassword')}
        </Link>
        <Link href={`/${locale}/register`} className="text-primary hover:underline">
          {t('auth.createAccount')}
        </Link>
      </div>
    </form>
  );
}

export default function LoginPage({ params }: { params: { locale: string } }) {
  const locale: Locale = params.locale === 'en' ? 'en' : 'ar';
  return (
    <Suspense>
      <LoginForm locale={locale} />
    </Suspense>
  );
}
