'use client';

/**
 * SessionProvider + shell for every authenticated page.
 */
import { AppShell } from '@/components/app/AppShell';
import { SessionProvider } from '@/lib/session';
import { defaultLocale, isLocale, type Locale } from '@/lib/i18n';

export default function AppLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: { locale: string };
}) {
  const locale: Locale = isLocale(params.locale) ? params.locale : defaultLocale;
  return (
    <SessionProvider locale={locale}>
      <AppShell locale={locale}>{children}</AppShell>
    </SessionProvider>
  );
}
