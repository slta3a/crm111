import type { Metadata, Viewport } from 'next';
import { IBM_Plex_Sans_Arabic, Inter } from 'next/font/google';
import { notFound } from 'next/navigation';
import '../globals.css';
import { getDictionary, isLocale, type Locale } from '@/lib/i18n';

const arabic = IBM_Plex_Sans_Arabic({
  subsets: ['arabic', 'latin'],
  weight: ['300', '400', '500', '600', '700'],
  variable: '--font-ibm-plex-arabic',
  display: 'swap',
});

const latin = Inter({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-inter',
  display: 'swap',
});

export async function generateMetadata({ params }: { params: { locale: string } }): Promise<Metadata> {
  const locale: Locale = isLocale(params.locale) ? params.locale : 'ar';
  const dict = await getDictionary(locale);
  return {
    title: dict.metaTitle,
    description: dict.metaDescription,
    icons: { icon: '/icon.svg' },
  };
}

export const viewport: Viewport = {
  themeColor: '#0F766E',
};

export default function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: { locale: string };
}) {
  if (!isLocale(params.locale)) notFound();
  const dir = params.locale === 'en' ? 'ltr' : 'rtl';
  return (
    <html lang={params.locale} dir={dir} className={`${arabic.variable} ${latin.variable}`}>
      <body className="font-sans">{children}</body>
    </html>
  );
}
