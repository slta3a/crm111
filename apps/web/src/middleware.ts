import { NextResponse, type NextRequest } from 'next/server';

/** Auth pages that stay reachable without a session. */
const PUBLIC_SEGMENTS = new Set(['login', 'register', 'forgot-password', 'reset-password']);

/**
 * - `/` -> `/ar` (Arabic is the default locale)
 * - unknown first segment gets the locale prepended
 * - every app route requires the `insent_at` cookie (UX-only gate; the API
 *   enforces real authentication and authorization on every request).
 */
export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  if (pathname === '/' || pathname === '//') {
    return NextResponse.redirect(new URL('/ar', req.url));
  }

  const segments = pathname.split('/').filter(Boolean);
  const maybeLocale = segments[0] ?? '';
  let locale: string;
  let rest: string[];
  if (maybeLocale === 'ar' || maybeLocale === 'en') {
    locale = maybeLocale;
    rest = segments.slice(1);
  } else {
    locale = 'ar';
    rest = segments;
  }

  const target = `/${locale}${rest.length ? '/' + rest.join('/') : ''}`;
  if (target !== pathname) {
    return NextResponse.redirect(new URL(target, req.url));
  }

  const first = rest[0] ?? '';
  const needsAuth = first !== '' && !PUBLIC_SEGMENTS.has(first);
  if (needsAuth && !req.cookies.get('insent_at')) {
    const loginUrl = new URL(`/${locale}/login`, req.url);
    if (rest.length > 0) loginUrl.searchParams.set('next', pathname);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|icon.svg|.*\\.(?:svg|png|jpg|jpeg|webp|ico|css|js|map)$).*)',
  ],
};
