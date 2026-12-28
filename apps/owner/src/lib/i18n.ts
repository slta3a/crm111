import { ar } from '@/dictionaries/ar';
import { en } from '@/dictionaries/en';
import type { Dictionary } from '@/dictionaries/ar';

export type Locale = 'ar' | 'en';
export const locales: readonly Locale[] = ['ar', 'en'];
export const defaultLocale: Locale = 'ar';

export function isLocale(value: string): value is Locale {
  return value === 'ar' || value === 'en';
}

export function getDict(locale: Locale): Dictionary {
  return locale === 'en' ? en : ar;
}

/** Dynamic key lookup (error codes etc.). */
export function dictValue(dict: Dictionary, key: string): string | undefined {
  return (dict as Record<string, string>)[key];
}

/** Simple {var} template interpolation. */
export function fmt(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (m, name) =>
    name in vars ? String(vars[name]) : m,
  );
}

/** First non-null/undefined value (stats DTOs have aliased keys). */
export function pick<T>(...values: (T | null | undefined)[]): T | undefined {
  for (const v of values) {
    if (v !== null && v !== undefined) return v;
  }
  return undefined;
}

const intlLocale = (locale: Locale): string =>
  locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB';

/** Latin digits everywhere (design system §2). */
export function fmtNumber(locale: Locale, value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return new Intl.NumberFormat(intlLocale(locale)).format(value);
}

/** EGP currency, Latin digits. */
export function fmtCurrency(locale: Locale, value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return new Intl.NumberFormat(
    locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-EG',
    { style: 'currency', currency: 'EGP', maximumFractionDigits: 2 },
  ).format(value);
}

export function fmtDate(locale: Locale, value: string | null | undefined): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat(intlLocale(locale), {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(d);
}

export function fmtDateTime(locale: Locale, value: string | null | undefined): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat(intlLocale(locale), {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

/** Storage is reported in MB by the owner API. */
export function fmtStorage(
  locale: Locale,
  valueMb: number | null | undefined,
): string {
  if (valueMb === null || valueMb === undefined) return '—';
  if (valueMb >= 1024) {
    return `${new Intl.NumberFormat(intlLocale(locale), {
      maximumFractionDigits: 1,
    }).format(valueMb / 1024)} GB`;
  }
  return `${fmtNumber(locale, Math.round(valueMb))} MB`;
}

/** Days from now until `value` (negative = already past). */
export function daysUntil(value: string | null | undefined): number | null {
  if (!value) return null;
  const d = new Date(value).getTime();
  if (Number.isNaN(d)) return null;
  return Math.ceil((d - Date.now()) / 86_400_000);
}
