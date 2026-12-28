'use client';

import { useState } from 'react';
import Link from 'next/link';
import { apiPost } from '@/lib/api';
import { getT, type Locale } from '@/lib/i18n';
import { Button, Field, Input } from '@/components/ui/primitives';

export default function ForgotPasswordPage({ params }: { params: { locale: string } }) {
  const locale: Locale = params.locale === 'en' ? 'en' : 'ar';
  const t = getT(locale);
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.includes('@')) return;
    setLoading(true);
    try {
      await apiPost('/auth/password/forgot', { email });
    } catch {
      /* uniform response — never reveal account existence */
    } finally {
      setLoading(false);
      setSent(true);
    }
  };

  if (sent) {
    return (
      <div className="flex flex-col items-center gap-3 py-4 text-center">
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-primary-soft text-xl text-primary">✓</span>
        <h1 className="text-lg font-bold text-ink">{t('auth.resetSentTitle')}</h1>
        <p className="text-xs text-muted">{t('auth.resetSentHint')}</p>
        <Link href={`/${locale}/login`} className="text-sm text-primary hover:underline">
          {t('common.backToLogin')}
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <div>
        <h1 className="text-lg font-bold text-ink">{t('auth.forgotTitle')}</h1>
        <p className="mt-1 text-xs text-muted">{t('auth.forgotHint')}</p>
      </div>
      <Field label={t('auth.email')} required>
        <Input dir="ltr" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      </Field>
      <Button type="submit" loading={loading} className="w-full">
        {t('auth.sendResetLink')}
      </Button>
      <Link href={`/${locale}/login`} className="text-center text-xs text-primary hover:underline">
        {t('common.backToLogin')}
      </Link>
    </form>
  );
}
