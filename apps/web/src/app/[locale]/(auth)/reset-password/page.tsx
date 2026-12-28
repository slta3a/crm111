'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { apiPost, errCode } from '@/lib/api';
import { getT, type Locale } from '@/lib/i18n';
import { Button, Field, Input } from '@/components/ui/primitives';

function ResetForm({ locale }: { locale: Locale }) {
  const t = getT(locale);
  const router = useRouter();
  const search = useSearchParams();
  const token = search.get('token') ?? '';
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 10 || !/\d/.test(password)) {
      setError(t('auth.passwordHint'));
      return;
    }
    if (password !== confirm) {
      setError(t('auth.passwordMismatch'));
      return;
    }
    setLoading(true);
    try {
      await apiPost('/auth/password/reset', { token, password });
      router.replace(`/${locale}/login`);
    } catch (err) {
      setError(errCode(err) === 'RESET_TOKEN_INVALID' ? t('auth.resetTokenInvalid') : t('error.UNEXPECTED'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <h1 className="text-lg font-bold text-ink">{t('auth.resetTitle')}</h1>
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-danger" role="alert">{error}</p>}
      {!token && <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-danger">{t('auth.resetTokenMissing')}</p>}
      <Field label={t('auth.newPassword')} required>
        <Input dir="ltr" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
      </Field>
      <Field label={t('auth.confirmPassword')} required>
        <Input dir="ltr" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" />
      </Field>
      <Button type="submit" loading={loading} disabled={!token} className="w-full">
        {t('common.confirm')}
      </Button>
    </form>
  );
}

export default function ResetPasswordPage({ params }: { params: { locale: string } }) {
  const locale: Locale = params.locale === 'en' ? 'en' : 'ar';
  return (
    <Suspense>
      <ResetForm locale={locale} />
    </Suspense>
  );
}
