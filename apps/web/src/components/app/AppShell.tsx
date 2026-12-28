'use client';

/**
 * Application shell: professional collapsible sidebar (desktop), glass
 * dropdown (tablet), bottom navigation (mobile), notification bell, profile
 * menu, subscription banner and the dynamic user watermark
 * (docs/SECURITY.md §8 — honest screenshot deterrence).
 */
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { apiGet, apiPost } from '@/lib/api';
import { getT, type Locale } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import type { NotificationDto } from '@/lib/types';
import { DropdownMenu, MenuItem } from '@/components/ui/dropdown';
import { Badge, Button, IconButton, Skeleton } from '@/components/ui/primitives';

/* ------------------------------- icon set ----------------------------------- */

const ICONS: Record<string, string> = {
  dashboard: 'M3 12 12 3l9 9M5 10v10h5v-6h4v6h5V10',
  leads: 'M16 21v-2a4 4 0 0 0-8 0v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm9-3h-1M4 8H3',
  pipeline: 'M4 5h5v14H4zM11 5h4v9h-4zM17 5h3v6h-3z',
  tasks: 'm5 13 4 4L19 7',
  calendar: 'M8 3v3m8-3v3M4 9h16M5 6h14v15H5zM9 14h2m4 0h2',
  projects: 'M5 21V5l7-2v18M12 21h7V9l-7-2M8 9h1m-1 4h1m-1 4h1',
  units: 'M4 4h16v16H4zM4 10h16M10 4v16',
  campaigns: 'm3 11 18-6-4 16-5-5-2 4-2-6z',
  automation: 'M13 2 4 14h6l-1 8 9-12h-6l1-8Z',
  goals: 'M12 12m-9 0a9 9 0 1 0 18 0 9 9 0 1 0-18 0M12 12m-5 0a5 5 0 1 0 10 0 5 5 0 1 0-10 0M12 12m-1 0a1 1 0 1 0 2 0 1 1 0 1 0-2 0',
  reports: 'M4 20V9m5 11V4m5 16v-7m5 7V7',
  analytics: 'M12 3a9 9 0 1 0 9 9h-9V3Z',
  team: 'M17 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2M10 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm11 10v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8',
  billing: 'M2 7h20v12H2zM2 11h20M6 15h4',
  audit: 'M12 8v5m0 4h.01M5 21h14a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2Z',
  support: 'M12 21a9 9 0 1 0-9-9c0 2 .8 3.7 2 5v3h3c1.3.8 2.6 1 4 1Zm-2-11h.01M14 10h.01M8 13h.01M16 13h.01',
  help: 'M12 17h.01M9.1 9a3 3 0 1 1 5.8 1c0 2-2.9 2.2-2.9 4M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm8-3a8 8 0 0 0-.2-1.7l2-1.5-2-3.4-2.3 1a8 8 0 0 0-3-1.7L14 2h-4l-.5 2.7a8 8 0 0 0-3 1.7l-2.3-1-2 3.4 2 1.5A8 8 0 0 0 4 12c0 .6.1 1.1.2 1.7l-2 1.5 2 3.4 2.3-1a8 8 0 0 0 3 1.7L10 22h4l.5-2.7a8 8 0 0 0 3-1.7l2.3 1 2-3.4-2-1.5c.1-.6.2-1.1.2-1.7Z',
  bell: 'M6 8a6 6 0 0 1 12 0c0 7 3 8 3 8H3s3-1 3-8M13.7 21a2 2 0 0 1-3.4 0',
  logout: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4m7 14 5-5-5-5m5 5H9',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
};

export function Icon({ name, className = 'h-5 w-5' }: { name: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={ICONS[name] ?? ICONS.dashboard} />
    </svg>
  );
}

/* --------------------------------- nav model --------------------------------- */

interface NavItem {
  key: string;
  path: string;
  permission?: string;
  mobile?: boolean;
}

const NAV_SECTIONS: Array<{ key: string; items: NavItem[] }> = [
  {
    key: 'nav.main',
    items: [{ key: 'nav.dashboard', path: 'dashboard' }],
  },
  {
    key: 'nav.work',
    items: [
      { key: 'nav.leads', path: 'leads', permission: 'leads.view', mobile: true },
      { key: 'nav.pipeline', path: 'pipeline', permission: 'pipeline.view' },
      { key: 'nav.tasks', path: 'tasks', permission: 'tasks.view', mobile: true },
      { key: 'nav.calendar', path: 'calendar', permission: 'calendar.view', mobile: true },
    ],
  },
  {
    key: 'nav.inventory',
    items: [
      { key: 'nav.projects', path: 'projects', permission: 'projects.view' },
      { key: 'nav.units', path: 'units', permission: 'units.view' },
    ],
  },
  {
    key: 'nav.growth',
    items: [
      { key: 'nav.campaigns', path: 'campaigns', permission: 'campaigns.view' },
      { key: 'nav.automation', path: 'automation', permission: 'automations.view' },
      { key: 'nav.goals', path: 'goals', permission: 'goals.view' },
      { key: 'nav.reports', path: 'reports', permission: 'reports.view' },
      { key: 'nav.analytics', path: 'analytics', permission: 'analytics.view' },
    ],
  },
  {
    key: 'nav.company',
    items: [
      { key: 'nav.team', path: 'team', permission: 'team.view' },
      { key: 'nav.billing', path: 'billing', permission: 'billing.view' },
      { key: 'nav.audit', path: 'audit', permission: 'audit.view' },
      { key: 'nav.support', path: 'support', permission: 'support.view' },
      { key: 'nav.help', path: 'help' },
      { key: 'nav.settings', path: 'settings' },
    ],
  },
];

/* ------------------------------- notifications -------------------------------- */

function NotificationBell({ locale }: { locale: Locale }) {
  const t = getT(locale);
  const [items, setItems] = useState<NotificationDto[]>([]);
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await apiGet<{ items: NotificationDto[]; unread: number }>(
        '/notifications?unreadOnly=false&pageSize=10',
      );
      setItems(res.items ?? []);
      setUnread(res.unread ?? 0);
    } catch {
      /* silent — the bell must never break the shell */
    }
  }, []);

  useEffect(() => {
    void load();
    const id = setInterval(load, 60_000);
    return () => clearInterval(id);
  }, [load]);

  const markAllRead = async () => {
    await apiPost('/notifications/read-all').catch(() => undefined);
    void load();
  };

  return (
    <DropdownMenu
      align="end"
      trigger={
        <span className="relative inline-flex">
          <IconButton label={t('nav.notifications')}>
            <Icon name="bell" />
          </IconButton>
          {unread > 0 && (
            <span className="absolute -end-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-bold text-white tabular-nums">
              {unread > 9 ? '9+' : unread}
            </span>
          )}
        </span>
      }
    >
      {(close) => (
        <div className="w-80">
          <div className="flex items-center justify-between px-2 py-1.5">
            <span className="text-xs font-semibold text-ink">{t('nav.notifications')}</span>
            {unread > 0 && (
              <button onClick={markAllRead} className="text-[11px] text-primary hover:underline">
                {t('nav.markAllRead')}
              </button>
            )}
          </div>
          <div className="max-h-72 overflow-y-auto">
            {items.length === 0 && <p className="px-2 py-6 text-center text-xs text-muted">{t('common.noData')}</p>}
            {items.map((n) => (
              <button
                key={n.id}
                onClick={async () => {
                  await apiPost(`/notifications/${n.id}/read`).catch(() => undefined);
                  void load();
                  close();
                }}
                className={`flex w-full flex-col gap-0.5 rounded-lg px-3 py-2 text-start transition-colors hover:bg-base ${n.readAt ? 'opacity-60' : ''}`}
              >
                <span className="text-xs font-semibold text-ink">{n.title}</span>
                <span className="text-xs text-muted">{n.body}</span>
                <span className="text-[10px] text-muted">{new Date(n.createdAt).toLocaleString(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB')}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </DropdownMenu>
  );
}

/* --------------------------------- the shell --------------------------------- */

export function AppShell({ locale, children }: { locale: Locale; children: ReactNode }) {
  const t = getT(locale);
  const pathname = usePathname() ?? '';
  const { me, loading, logout, can } = useSession();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileMore, setMobileMore] = useState(false);

  useEffect(() => {
    setCollapsed(window.localStorage.getItem('insent:sidebar') === '1');
  }, []);
  const toggleSidebar = () => {
    setCollapsed((v) => {
      window.localStorage.setItem('insent:sidebar', v ? '0' : '1');
      return !v;
    });
  };

  const isActive = (path: string) => pathname === `/${locale}/${path}` || pathname.startsWith(`/${locale}/${path}/`);
  const href = (path: string) => `/${locale}/${path}`;

  const visibleSections = NAV_SECTIONS.map((s) => ({
    ...s,
    items: s.items.filter((i) => !i.permission || can(i.permission)),
  })).filter((s) => s.items.length > 0);
  const mobileItems = visibleSections.flatMap((s) => s.items).filter((i) => i.mobile);

  const watermark = me ? `${me.user.email} · ${new Date().toLocaleString(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB')}` : '';

  return (
    <div className="min-h-screen bg-base">
      {/* dynamic user watermark (screenshot deterrence — see SECURITY.md) */}
      {me && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-[5] select-none text-[11px] text-ink/[0.05]"
          style={{ backgroundImage: `repeating-linear-gradient(-30deg, transparent 0 340px, currentColor 340px 341px)` }}
        >
          <span className="absolute bottom-2 end-3 whitespace-nowrap">{watermark}</span>
          <span className="absolute top-2 start-3 whitespace-nowrap">{watermark}</span>
        </div>
      )}

      {/* -------------------------------- sidebar -------------------------------- */}
      <aside
        className={`fixed inset-y-0 start-0 z-30 hidden flex-col border-e border-line bg-card transition-[width] duration-200 lg:flex ${collapsed ? 'w-16' : 'w-60'}`}
      >
        <div className="flex h-16 items-center gap-2 border-b border-line px-4">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary text-sm font-bold text-white">IN</span>
          {!collapsed && <span className="text-sm font-bold tracking-wide text-ink">Insent CRM</span>}
        </div>
        <nav className="flex-1 space-y-4 overflow-y-auto px-2 py-4">
          {visibleSections.map((section) => (
            <div key={section.key}>
              {!collapsed && <p className="mb-1 px-3 text-[10px] font-semibold uppercase tracking-wider text-muted/70">{t(section.key)}</p>}
              <ul className="space-y-0.5">
                {section.items.map((item) => (
                  <li key={item.path}>
                    <Link
                      href={href(item.path)}
                      title={t(item.key)}
                      className={`flex h-9 items-center gap-2.5 rounded-lg px-3 text-sm transition-colors ${
                        isActive(item.path)
                          ? 'bg-primary-soft font-semibold text-primary'
                          : 'text-muted hover:bg-base hover:text-ink'
                      }`}
                    >
                      <Icon name={item.path} className="h-[18px] w-[18px] shrink-0" />
                      {!collapsed && <span className="truncate">{t(item.key)}</span>}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
        <button
          onClick={toggleSidebar}
          aria-label={t('nav.collapse')}
          className="flex h-10 items-center justify-center gap-2 border-t border-line text-xs text-muted hover:bg-base hover:text-ink"
        >
          {collapsed ? '»' : '«'} {!collapsed && <span>{t('nav.collapse')}</span>}
        </button>
      </aside>

      {/* --------------------------------- topbar -------------------------------- */}
      <div className={`flex min-h-screen flex-col transition-[padding] duration-200 lg:ps-[var(--sb)]`} style={{ ['--sb' as string]: collapsed ? '4rem' : '15rem' }}>
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-line bg-card/95 px-4 backdrop-blur-sm lg:px-6">
          <div className="flex items-center gap-2 lg:hidden">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-sm font-bold text-white">IN</span>
            <span className="text-sm font-bold text-ink">Insent CRM</span>
          </div>

          <div className="hidden items-center gap-2 lg:flex">
            {loading ? (
              <Skeleton className="h-4 w-40" />
            ) : me ? (
              <span className="text-sm text-muted">
                {me.tenant.name} · <Badge bg="#F0FDFA" text="#0F766E">{t(`role.${me.user.role}`)}</Badge>
              </span>
            ) : null}
          </div>

          <div className="flex items-center gap-1.5">
            <Link
              href={href(pathname.startsWith(`/${locale}/`) && pathname.split('/')[2] === 'en' ? pathname : `/${locale === 'ar' ? 'en' : 'ar'}${pathname.slice(3)}`)}
              className="hidden h-8 items-center rounded-lg border border-line px-2.5 text-xs text-muted transition-colors hover:bg-base hover:text-ink sm:inline-flex"
            >
              {locale === 'ar' ? 'EN' : 'ع'}
            </Link>
            <NotificationBell locale={locale} />
            <DropdownMenu
              align="end"
              trigger={
                <button className="flex h-9 w-9 items-center justify-center rounded-full bg-primary-soft text-sm font-bold text-primary" aria-label={t('nav.profile')}>
                  {(me?.user.fullName ?? '·').trim().charAt(0)}
                </button>
              }
            >
              <div className="min-w-56">
                <div className="border-b border-line px-3 py-2">
                  <p className="text-sm font-semibold text-ink">{me?.user.fullName ?? '—'}</p>
                  <p className="text-xs text-muted">{me?.user.email}</p>
                </div>
                <div className="pt-1">
                  <MenuItem onClick={() => (window.location.assign(`/${locale === 'ar' ? 'en' : 'ar'}${pathname.slice(3)}`))}>
                    🌐 {locale === 'ar' ? 'English' : 'العربية'}
                  </MenuItem>
                  <MenuItem danger onClick={() => void logout()}>
                    <Icon name="logout" className="h-4 w-4" /> {t('nav.logout')}
                  </MenuItem>
                </div>
              </div>
            </DropdownMenu>
          </div>
        </header>

        {/* subscription banner */}
        {!loading && me && !me.subscriptionActive && (
          <div className="flex flex-wrap items-center justify-center gap-2 border-b border-warning/30 bg-[#FFFBEB] px-4 py-2.5 text-center text-xs text-warning">
            <span className="font-semibold">{t('banner.subscriptionInactive')}</span>
            {can('billing.manage') && (
              <Link href={href('billing')} className="font-semibold text-warning underline underline-offset-2">
                {t('banner.activateNow')}
              </Link>
            )}
          </div>
        )}

        <main className="no-print flex-1 px-4 pb-24 pt-5 lg:px-6 lg:pb-8">
          <div className="mx-auto max-w-[1400px]">{children}</div>
        </main>
      </div>

      {/* ------------------------- mobile bottom navigation ---------------------- */}
      <nav className="fixed inset-x-0 bottom-0 z-30 flex h-14 items-stretch border-t border-line bg-card/95 backdrop-blur-md lg:hidden" aria-label="mobile nav">
        {mobileItems.map((item) => (
          <Link
            key={item.path}
            href={href(item.path)}
            className={`flex flex-1 flex-col items-center justify-center gap-0.5 text-[10px] ${isActive(item.path) ? 'text-primary' : 'text-muted'}`}
          >
            <Icon name={item.path} className="h-5 w-5" />
            <span className="truncate">{t(item.key)}</span>
          </Link>
        ))}
        <button
          onClick={() => setMobileMore(true)}
          className="flex flex-1 flex-col items-center justify-center gap-0.5 text-[10px] text-muted"
          aria-label={t('nav.more')}
        >
          <Icon name="more" className="h-5 w-5" />
          <span>{t('nav.more')}</span>
        </button>
      </nav>

      {mobileMore && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true">
          <button className="absolute inset-0 bg-ink/40" aria-label="close" onClick={() => setMobileMore(false)} />
          <div className="absolute inset-x-3 bottom-16 max-h-[70vh] overflow-y-auto rounded-2xl border border-line bg-white/95 p-2 shadow-modal backdrop-blur-md">
            {visibleSections.map((section) => (
              <div key={section.key} className="mb-2">
                <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted/70">{t(section.key)}</p>
                {section.items.map((item) => (
                  <Link
                    key={item.path}
                    href={href(item.path)}
                    onClick={() => setMobileMore(false)}
                    className="flex h-10 items-center gap-2.5 rounded-lg px-3 text-sm text-ink hover:bg-base"
                  >
                    <Icon name={item.path} className="h-[18px] w-[18px] text-muted" />
                    {t(item.key)}
                  </Link>
                ))}
              </div>
            ))}
            <Button variant="secondary" size="sm" className="w-full" onClick={() => void logout()}>
              {t('nav.logout')}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
