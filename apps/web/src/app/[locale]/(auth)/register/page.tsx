'use client';

/**
 * Company registration — creates the tenant, the first admin and a 14-day
 * free trial, then signs the user straight into the dashboard.
 */
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { z } from 'zod';
import { apiPost, errCode } from '@/lib/api';
import { getT, type Locale } from '@/lib/i18n';
import { Button, Field, Input } from '@/components/ui/primitives';

const EGYPT_PHONE = /^(\+?20)?01[0125]\d{8}$/;

const RegisterSchema = z.object({
  companyName: z.string().min(2),
  fullName: z.string().min(2),
  email: z.string().email(),
  phone: z.string().regex(EGYPT_PHONE).optional().or(z.literal('')),
  password: z.string().min(10).regex(/[A-Za-z\u0600-\u06FF]/).regex(/\d/),
});

export default function RegisterPage({ params }: { params: { locale: string } }) {
  const locale: Locale = params.locale === 'en' ? 'en' : 'ar';
  const t = getT(locale);
  const router = useRouter();

  const [form, setForm] = useState({ companyName: '', fullName: '', email: '', phone: '', password: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setForm((f) => ({ ...f, [key]: e.target.value }));
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError(null);
    const parsed = RegisterSchema.safeParse(form);
    if (!parsed.success) {
      const map: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        map[issue.path[0] as string] = t('auth.invalidField');
      }
      setErrors(map);
      return;
    }
    setErrors({});
    setLoading(true);
    try {
      await apiPost('/auth/register', { ...form, locale });
      router.replace(`/${locale}/dashboard`);
    } catch (err) {
      const code = errCode(err);
      setServerError(code === 'EMAIL_TAKEN' ? t('auth.emailTaken') : t('error.UNEXPECTED'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <div>
        <h1 className="text-lg font-bold text-ink">{t('auth.registerTitle')}</h1>
        <p className="mt-1 text-xs text-muted">{t('auth.trialNote')}</p>
      </div>
      {serverError && <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-danger" role="alert">{serverError}</p>}

      <Field label={t('auth.companyName')} required error={errors.companyName}>
        <Input value={form.companyName} onChange={set('companyName')} />
      </Field>
      <Field label={t('auth.fullName')} required error={errors.fullName}>
        <Input value={form.fullName} onChange={set('fullName')} />
      </Field>
      <Field label={t('auth.email')} required error={errors.email}>
        <Input dir="ltr" type="email" value={form.email} onChange={set('email')} autoComplete="email" />
      </Field>
      <Field label={t('auth.phone')} error={errors.phone}>
        <Input dir="ltr" inputMode="tel" value={form.phone} onChange={set('phone')} placeholder="01xxxxxxxxx" />
      </Field>
      <Field label={t('auth.password')} required error={errors.password}>
        <Input dir="ltr" type="password" value={form.password} onChange={set('password')} autoComplete="new-password" />
        <span className="mt-1 block text-[11px] text-muted">{t('auth.passwordHint')}</span>
      </Field>

      <Button type="submit" loading={loading} className="w-full">
        {t('auth.startTrial')}
      </Button>

      <p className="text-center text-xs text-muted">
        {t('auth.haveAccount')}{' '}
        <Link href={`/${locale}/login`} className="text-primary hover:underline">
          {t('auth.login')}
        </Link>
      </p>
    </form>
  );
}
