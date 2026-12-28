import type { Locale } from '@/lib/i18n';

export const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000';
export const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

export function registerUrl(locale: Locale): string {
  return `${appUrl}/${locale}/register`;
}

export function loginUrl(locale: Locale): string {
  return `${appUrl}/${locale}/login`;
}
