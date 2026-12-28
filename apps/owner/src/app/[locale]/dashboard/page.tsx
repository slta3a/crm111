'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { apiGet } from '@/lib/api';
import {
  daysUntil,
  fmt,
  fmtCurrency,
  fmtDate,
  fmtNumber,
  fmtStorage,
  getDict,
  isLocale,
  pick,
} from '@/lib/i18n';
import { useApiData } from '@/lib/useApi';
import { Shell } from '@/components/Shell';
import { StatCard, StatCardSkeleton } from '@/components/StatCard';
import { Badge, expiryTone } from '@/components/Badge';
import { ErrorState } from '@/components/ErrorState';
import { EmptyState } from '@/components/EmptyState';
import { TableSkeleton } from '@/components/Skeleton';
import type { DashboardStats } from '@/lib/types';

export default function DashboardPage() {
  const { locale: rawLocale } = useParams<{ locale: string }>();
  const locale = isLocale(rawLocale) ? rawLocale : 'ar';
  const dict = getDict(locale);
  const { data, error, loading, reload } = useApiData<DashboardStats>(
    () => apiGet<DashboardStats>('/stats/dashboard'),
    [],
  );

  const stats = data ?? null;
  const expiring = stats?.expiringSoon ?? [];

  const kpis = [
    {
      label: dict['dashboard.kpi.totalCompanies'],
      value: fmtNumber(locale, pick(stats?.totalCompanies, stats?.companies) ?? 0),
    },
    {
      label: dict['dashboard.kpi.activeSubscriptions'],
      value: fmtNumber(locale, pick(stats?.activeSubscriptions, stats?.active) ?? 0),
    },
    {
      label: dict['dashboard.kpi.trials'],
      value: fmtNumber(locale, pick(stats?.trials) ?? 0),
    },
    {
      label: dict['dashboard.kpi.expired'],
      value: fmtNumber(locale, pick(stats?.expired) ?? 0),
    },
    {
      label: dict['dashboard.kpi.suspended'],
      value: fmtNumber(locale, pick(stats?.suspended) ?? 0),
    },
    {
      label: dict['dashboard.kpi.pendingPayments'],
      value: fmtNumber(locale, pick(stats?.pendingPayments, stats?.pending) ?? 0),
    },
    {
      label: dict['dashboard.kpi.totalUsers'],
      value: fmtNumber(locale, pick(stats?.totalUsers, stats?.users) ?? 0),
    },
    {
      label: dict['dashboard.kpi.totalUnits'],
      value: fmtNumber(locale, pick(stats?.totalUnits, stats?.units) ?? 0),
    },
    {
      label: dict['dashboard.kpi.storage'],
      value: fmtStorage(locale, pick(stats?.storageMb, stats?.storage) ?? 0),
    },
    {
      label: dict['dashboard.kpi.mrr'],
      value: fmtCurrency(locale, pick(stats?.mrr) ?? 0),
    },
  ];

  return (
    <Shell locale={locale} dict={dict}>
      <div className="mb-6">
        <h1 className="text-2xl font-semibold">{dict['dashboard.title']}</h1>
        <p className="mt-1 text-sm text-muted">{dict['dashboard.subtitle']}</p>
      </div>

      {error ? (
        <div className="rounded-xl border border-line bg-card">
          <ErrorState
            title={dict['common.unexpected']}
            description={error}
            onRetry={reload}
            retryLabel={dict['common.retry']}
          />
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-5">
            {loading && !stats
              ? Array.from({ length: 10 }).map((_, i) => (
                  <StatCardSkeleton key={i} />
                ))
              : kpis.map((kpi) => (
                  <StatCard key={kpi.label} label={kpi.label} value={kpi.value} />
                ))}
          </div>

          <section className="mt-6 rounded-xl border border-line bg-card">
            <div className="flex flex-col gap-1 border-b border-line p-5">
              <h2 className="text-base font-semibold">
                {dict['dashboard.expiring.title']}
              </h2>
              <p className="text-xs text-muted">{dict['dashboard.expiring.desc']}</p>
            </div>
            {loading && !stats ? (
              <TableSkeleton rows={4} cols={3} />
            ) : expiring.length === 0 ? (
              <EmptyState compact title={dict['dashboard.expiring.empty']} />
            ) : (
              <ul className="divide-y divide-line">
                {expiring.map((row, i) => {
                  const days = daysUntil(row.expiresAt ?? null);
                  const companyId = row.companyId ?? row.id;
                  const href = companyId
                    ? `/${locale}/companies/${companyId}`
                    : null;
                  return (
                    <li
                      key={companyId ?? row.name + i}
                      className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5"
                    >
                      <div className="flex min-w-0 flex-col">
                        {href ? (
                          <Link
                            href={href}
                            className="truncate text-sm font-medium hover:text-primary"
                          >
                            {row.name}
                          </Link>
                        ) : (
                          <span className="truncate text-sm font-medium">
                            {row.name}
                          </span>
                        )}
                        {row.plan ? (
                          <span className="text-xs text-muted">{row.plan}</span>
                        ) : null}
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-xs text-muted">
                          {fmtDate(locale, row.expiresAt)}
                        </span>
                        <Badge tone={expiryTone(days)}>
                          {days === null
                            ? dict['common.dash']
                            : days < 0
                              ? dict['dashboard.expiring.expired']
                              : fmt(dict['dashboard.expiring.daysLeft'], { days })}
                        </Badge>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </>
      )}
    </Shell>
  );
}
