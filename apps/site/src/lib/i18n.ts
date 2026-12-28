import ar from '@/dictionaries/ar';
import en from '@/dictionaries/en';

export const locales = ['ar', 'en'] as const;
export type Locale = (typeof locales)[number];
export type Dictionary = typeof ar;
export const defaultLocale: Locale = 'ar';

export function isLocale(value: string): value is Locale {
  return (locales as readonly string[]).includes(value);
}

export async function getDictionary(locale: Locale): Promise<Dictionary> {
  switch (locale) {
    case 'en':
      return en;
    default:
      return ar;
  }
}
