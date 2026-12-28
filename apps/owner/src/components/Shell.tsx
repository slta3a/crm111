'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { apiGet, apiPost } from '@/lib/api';
import type { Dictionary } from '@/dictionaries/ar';
import type { Locale } from '@/lib/i18n';
import type { OwnerMe } from '@/lib/types';
import { SpinnerButton } from './SpinnerButton';

const STORAGE_KEY = 'insent-owner-sidebar-collapsed';

type IconProps = { className?: string };

function IconDashboard({ className = 'h-5 w-5' }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="3" width="7" height="9" rx="1.5" />
      <rect x="14" y="3" width="7" height="5" rx="1.5" />
      <rect x="14" y="12" width="7" height="9" rx="1.5" />
      <rect x="3" y="16" width="7" height="5" rx="1.5" />
    </svg>
  );
}

function IconBuilding({ className = 'h-5 w-5' }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="4" y="3" width="16" height="18" rx="2" />
      <path d="M9 7h2M13 7h2M9 11h2M13 11h2M9 15h2M13 15h2M10 21v-3h4v3" />
    </svg>
  );
}

function IconReceipt({ className = 'h-5 w-5' }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 3h14v18l-2.33-1.5L14.33 21 12 19.5 9.67 21l-2.34-1.5L5 21z" />
      <path d="M9 7h6M9 11h6M9 15h4" />
    </svg>
  );
}

function IconClipboard({ className = 'h-5 w-5' }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="5" y="4" width="14" height="17" rx="2" />
      <path d="M9 4a3 3 0 0 1 6 0M9 10h2M9 14h2M13 10h2M13 14h2" />
    </svg>
  );
}

function Logo() {
  return (
    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary text-base font-bold text-white">
      I
    </span>
  );
}

interface NavItem {
  href: string;
  label: string;
  Icon: (props: IconProps) => JSX.Element;
}

export function Shell({
  locale,
  dict,
  children,
}: {
  locale: Locale;
  dict: Dictionary;
  children: ReactNode;
}) {
  const pathname = usePathname() ?? `/${locale}`;
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [me, setMe] = useState<OwnerMe | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);
  const userMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setCollapsed(window.localStorage.getItem(STORAGE_KEY) === '1');
  }, []);

  useEffect(() => {
    let alive = true;
    apiGet<OwnerMe>('/auth/me')
      .then((data) => {
        if (alive) setMe(data);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, []);

  // Close menus on navigation.
  useEffect(() => {
    setMobileOpen(false);
    setUserMenuOpen(false);
  }, [pathname]);

  const items: NavItem[] = [
    { href: `/${locale}/dashboard`, label: dict['nav.dashboard'], Icon: IconDashboard },
    { href: `/${locale}/companies`, label: dict['nav.companies'], Icon: IconBuilding },
    { href: `/${locale}/payments`, label: dict['nav.payments'], Icon: IconReceipt },
    { href: `/${locale}/audit`, label: dict['nav.audit'], Icon: IconClipboard },
  ];

  const isActive = (href: string) =>
    pathname === href || pathname.startsWith(`${href}/`);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      window.localStorage.setItem(STORAGE_KEY, prev ? '0' : '1');
      return !prev;
    });
  };

  const otherLocale = locale === 'ar' ? 'en' : 'ar';
  const langHref = `/${otherLocale}${pathname.slice(3)}`;

  const email = me?.user?.email ?? me?.email ?? '';
  const initial = email ? email[0].toUpperCase() : 'O';

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await apiPost('/auth/logout');
    } catch {
      /* even if the call fails, drop the local session */
    }
    window.location.assign(`/${locale}/login`);
  }

  const navLink = (item: NavItem, collapsedMode = false) => {
    const active = isActive(item.href);
    return (
      <Link
        key={item.href}
        href={item.href}
        title={collapsedMode ? item.label : undefined}
        aria-current={active ? 'page' : undefined}
        className={`flex h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors duration-150 ${
          collapsedMode ? 'justify-center px-0' : ''
        } ${
          active
            ? 'bg-primary-soft text-primary'
            : 'text-muted hover:bg-base hover:text-ink'
        }`}
      >
        <item.Icon className="h-5 w-5 shrink-0" />
        {!collapsedMode ? <span className="truncate">{item.label}</span> : null}
      </Link>
    );
  };

  return (
    <div className="min-h-screen">
      {/* Desktop sidebar (start side): 240px expanded / 64px collapsed */}
      <aside
        className={`fixed inset-y-0 start-0 z-40 hidden flex-col border-e border-line bg-card transition-[width] duration-200 lg:flex ${
          collapsed ? 'w-16' : 'w-60'
        }`}
      >
        <div className="flex h-16 shrink-0 items-center gap-3 border-b border-line px-4">
          <Logo />
          {!collapsed ? (
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold leading-4">
                {dict['app.name']}
              </p>
              <p className="mt-0.5 truncate text-[11px] text-muted">
                {dict['app.console']}
              </p>
            </div>
          ) : null}
        </div>
        <nav className="flex-1 space-y-1 overflow-y-auto p-3">
          {items.map((item) => navLink(item, collapsed))}
        </nav>
        <div className="border-t border-line p-3">
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-label={collapsed ? dict['nav.expand'] : dict['nav.collapse']}
            className="flex h-10 w-full items-center justify-center gap-2 rounded-lg text-xs font-medium text-muted transition-colors hover:bg-base hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
          >
            <svg
              className={`h-4 w-4 transition-transform rtl:rotate-180 ${
                collapsed ? '' : 'rotate-180 rtl:rotate-0'
              }`}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M11 17l-5-5 5-5M18 17l-5-5 5-5" />
            </svg>
            {!collapsed ? <span>{dict['nav.collapse']}</span> : null}
          </button>
        </div>
      </aside>

      {/* Tablet menu (glassmorphism dropdown from the topbar) */}
      {mobileOpen ? (
        <div className="fixed inset-x-0 top-16 z-40 border-b border-line bg-white/80 backdrop-blur-md sm:lg-hidden lg:hidden">
          <nav className="mx-auto max-w-[1400px] space-y-1 p-3">
            {items.map((item) => navLink(item))}
          </nav>
        </div>
      ) : null}

      <div
        className={`flex min-h-screen flex-col transition-[padding] duration-200 ${
          collapsed ? 'lg:ps-16' : 'lg:ps-60'
        }`}
      >
        {/* Topbar */}
        <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center gap-2 border-b border-line bg-card/80 px-4 backdrop-blur-md sm:px-6">
          <button
            type="button"
            onClick={() => setMobileOpen((o) => !o)}
            aria-label={dict['nav.openMenu']}
            aria-expanded={mobileOpen}
            className="hidden h-10 w-10 items-center justify-center rounded-lg text-muted transition-colors hover:bg-base hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 sm:inline-flex lg:hidden"
          >
            <svg
              className="h-5 w-5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </button>

          <div className="flex items-center gap-2.5 lg:hidden">
            <Logo />
            <span className="text-sm font-semibold">{dict['app.console']}</span>
          </div>

          <div className="ms-auto flex items-center gap-1">
            <Link
              href={langHref}
              aria-label={dict['shell.toggleLangAria']}
              className="flex h-10 items-center rounded-lg px-3 text-xs font-medium text-muted transition-colors hover:bg-base hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
            >
              {dict['shell.toggleLang']}
            </Link>

            <div className="relative" ref={userMenuRef}>
              <button
                type="button"
                onClick={() => setUserMenuOpen((o) => !o)}
                aria-haspopup="menu"
                aria-expanded={userMenuOpen}
                aria-label={dict['shell.userMenu']}
                className="flex h-10 items-center gap-1.5 rounded-lg px-1.5 transition-colors hover:bg-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-sm font-semibold text-white">
                  {initial}
                </span>
                <svg
                  className="h-4 w-4 text-muted"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M6 9l6 6 6-6" />
                </svg>
              </button>
              {userMenuOpen ? (
                <div
                  role="menu"
                  className="absolute end-0 top-full z-50 mt-2 w-60 rounded-xl border border-line bg-card p-2 shadow-modal"
                >
                  <p className="truncate px-3 py-2 text-xs text-muted" dir="ltr">
                    {email || '—'}
                  </p>
                  <div className="my-1 border-t border-line" />
                  <SpinnerButton
                    variant="ghost"
                    size="sm"
                    className="w-full justify-start !text-danger hover:!bg-red-50"
                    onClick={handleLogout}
                    loading={loggingOut}
                  >
                    <svg
                      className="h-4 w-4"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                      <path d="M16 17l5-5-5-5M21 12H9" />
                    </svg>
                    {loggingOut ? dict['shell.loggingOut'] : dict['shell.logout']}
                  </SpinnerButton>
                </div>
              ) : null}
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1400px] flex-1 p-4 pb-24 sm:p-6 lg:pb-6">
          {children}
        </main>
      </div>

      {/* Mobile bottom navigation */}
      <nav className="fixed inset-x-0 bottom-0 z-40 flex h-14 items-stretch border-t border-line bg-card/95 backdrop-blur sm:hidden">
        {items.map((item) => {
          const active = isActive(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? 'page' : undefined}
              className={`flex flex-1 flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
                active ? 'bg-primary-soft text-primary' : 'text-muted'
              }`}
            >
              <item.Icon className="h-5 w-5" />
              <span className="truncate">{item.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
