import Link from 'next/link';
import { getT, type Locale } from '@/lib/i18n';

/** Centered auth card layout (login / register / password reset). */
export default function AuthLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: { locale: string };
}) {
  const locale = (params.locale === 'en' ? 'en' : 'ar') as Locale;
  const t = getT(locale);
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-base px-4 py-10">
      <div className="mb-6 flex items-center gap-2.5">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary text-base font-bold text-white">IN</span>
        <div>
          <p className="text-base font-bold text-ink">Insent CRM</p>
          <p className="text-xs text-muted">{t('auth.tagline')}</p>
        </div>
      </div>
      <div className="w-full max-w-md rounded-2xl border border-line bg-card p-6 sm:p-8">{children}</div>
      <div className="mt-6 flex items-center gap-4 text-xs text-muted">
        <Link href={`/${locale === 'ar' ? 'en' : 'ar'}/login`} className="hover:text-primary">
          {locale === 'ar' ? 'English' : 'العربية'}
        </Link>
        <span>·</span>
        <a href="/" className="hover:text-primary">
          {t('auth.backToSite')}
        </a>
      </div>
    </div>
  );
}
