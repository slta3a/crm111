import { ar } from '@/dictionaries/ar';
import { en } from '@/dictionaries/en';

/**
 * Arabic-first i18n (docs/DESIGN-SYSTEM.md §6).
 * `ar` is the source of truth; `en` mirrors its keys. `t()` falls back to
 * the Arabic value, then to the key itself — a missing string never crashes.
 */

export type Locale = 'ar' | 'en';
export const defaultLocale: Locale = 'ar';
export const locales: Locale[] = ['ar', 'en'];

export function isLocale(value: string): value is Locale {
  return value === 'ar' || value === 'en';
}

export type Dict = Record<string, string>;

export function getDictionary(locale: Locale): Dict {
  return locale === 'en' ? (en as Dict) : (ar as Dict);
}

export function getT(locale: Locale): (key: string) => string {
  const dict = getDictionary(locale);
  const fallback = ar as Dict;
  return (key: string): string => dict[key] ?? fallback[key] ?? key;
}
