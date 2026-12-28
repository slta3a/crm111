'use client';

import { useEffect, useMemo, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { apiGet, apiPost } from '@/lib/api';
import { fmt, fmtDate, fmtNumber, fmtStorage, getDict, isLocale, pick } from '@/lib/i18n';
import { useApiData } from '@/lib/useApi';
import { extractPagination, type Company, type CompanyStatus } from '@/lib/types';
import { Shell } from '@/components/Shell';
import { DataTable, type Column } from '@/components/DataTable';
import { CompanyStatusBadge } from '@/components/StatusBadge';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { SpinnerButton } from '@/components/SpinnerButton';
import { ErrorState } from '@/components/ErrorState';
import { useToast } from '@/components/Toast';

const STATUS_FILTERS: ('ALL' | CompanyStatus)[] = [
  'ALL',
  'TRIAL',
  'ACTIVE',
  'SUSPENDED',
  'EXPIRED',
];

export default function CompaniesPage() {
  const { locale: rawLocale } = useParams<{ locale: string }>();
  const locale = isLocale(rawLocale) ? rawLocale : 'ar';
  const dict = getDict(locale);
  const router = useRouter();
  const toast = useToast();

  const [searchInput, setSearchInput] = useState('');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<'ALL' | CompanyStatus>('ALL');
  const [page, setPage] = useState(1);
  const [dialog, setDialog] = useState<{
    company: Company;
    action: 'suspend' | 'activate';
  } | null>(null);
  const [statusBusy, setStatusBusy] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setQ(searchInput.trim());
      setPage(1);
    }, 400);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const query = useMemo(() => {
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (status !== 'ALL') params.set('status', status);
    if (page > 1) params.set('page', String(page));
    const qs = params.toString();
    return qs ? `?${qs}` : '';
  }, [q, status, page]);

  const { data, error, loading, reload } = useApiData(
    () => apiGet<unknown>(`/companies${query}`),
    [query],
  );
  const { items, info } = useMemo(
    () => extractPagination<Company>(data, page),
    [data, page],
  );

  async function confirmStatusChange() {
    if (!dialog) return;
    setStatusBusy(true);
    try {
      await apiPost(`/companies/${dialog.company.id}/status`, {
        status: dialog.action === 'suspend' ? 'SUSPENDED' : 'ACTIVE',
      });
      toast.push(
        dialog.action === 'suspend'
          ? dict['companies.suspended.toast']
          : dict['companies.activated.toast'],
      );
      setDialog(null);
      reload();
    } catch {
      toast.push(dict['common.unexpected'], 'error');
      setDialog(null);
    } finally {
      setStatusBusy(false);
    }
  }

  const columns: Column<Company>[] = [
    {
      key: 'name',
      header: dict['common.name'],
      render: (c) => (
        <div className="min-w-0 max-w-[240px]">
          <p className="truncate font-medium">{c.name}</p>
          {c.ownerEmail ?? c.email ? (
            <p dir="ltr" className="mt-0.5 truncate text-xs text-muted">
              {c.ownerEmail ?? c.email}
            </p>
          ) : null}
        </div>
      ),
    },
    {
      key: 'status',
      header: dict['common.status'],
      render: (c) => <CompanyStatusBadge dict={dict} status={c.status} />,
    },
    {
      key: 'plan',
      header: dict['common.plan'],
      render: (c) =>
        c.subscription?.plan ??
        c.subscription?.planName ??
        c.plan ??
        dict['common.dash'],
    },
    {
      key: 'expiresAt',
      header: dict['common.expires'],
      render: (c) => fmtDate(locale, c.subscription?.expiresAt ?? c.expiresAt),
    },
    {
      key: 'users',
      header: dict['common.users'],
      render: (c) => fmtNumber(locale, pick(c.usage?.users, c.users) ?? 0),
    },
    {
      key: 'units',
      header: dict['common.units'],
      render: (c) => fmtNumber(locale, pick(c.usage?.units, c.units) ?? 0),
    },
    {
      key: 'storageMb',
      header: dict['common.storage'],
      render: (c) => fmtStorage(locale, pick(c.usage?.storageMb, c.storageMb)),
    },
    {
      key: 'createdAt',
      header: dict['common.created'],
      render: (c) => fmtDate(locale, c.createdAt),
    },
    {
      key: 'actions',
      header: dict['common.actions'],
      render: (c) => (
        <div
          className="flex justify-end gap-2"
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => e.stopPropagation()}
        >
          {c.status === 'SUSPENDED' ? (
            <SpinnerButton
              size="sm"
              variant="secondary"
              onClick={() => setDialog({ company: c, action: 'activate' })}
            >
              {dict['companies.activate']}
            </SpinnerButton>
          ) : (
            <SpinnerButton
              size="sm"
              variant="secondary"
              className="!text-danger hover:!bg-red-50"
              onClick={() => setDialog({ company: c, action: 'suspend' })}
            >
              {dict['companies.suspend']}
            </SpinnerButton>
          )}
        </div>
      ),
    },
  ];

  return (
    <Shell locale={locale} dict={dict}>
      <div className="mb-6">
        <h1 className="text-2xl font-semibold">{dict['companies.title']}</h1>
        <p className="mt-1 text-sm text-muted">{dict['companies.subtitle']}</p>
      </div>

      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative w-full lg:max-w-sm">
          <span className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-muted">
            <svg
              className="h-4 w-4"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <circle cx="11" cy="11" r="7" />
              <path d="M21 21l-4.35-4.35" />
            </svg>
          </span>
          <input
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder={dict['companies.searchPlaceholder']}
            aria-label={dict['common.search']}
            className="h-10 w-full rounded-lg border border-line bg-card ps-9 pe-3 text-sm outline-none transition-colors focus:ring-2 focus:ring-primary/40"
          />
        </div>
        <div
          role="group"
          aria-label={dict['common.status']}
          className="flex flex-wrap gap-2"
        >
          {STATUS_FILTERS.map((value) => {
            const active = status === value;
            const label =
              value === 'ALL'
                ? dict['common.all']
                : dict[`companies.status.${value}`];
            return (
              <button
                key={value}
                type="button"
                onClick={() => {
                  setStatus(value);
                  setPage(1);
                }}
                aria-pressed={active}
                className={`h-9 rounded-lg border px-3 text-xs font-medium transition-colors duration-150 ${
                  active
                    ? 'border-primary bg-primary-soft text-primary'
                    : 'border-line bg-card text-muted hover:bg-base hover:text-ink'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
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
        <DataTable<Company>
          locale={locale}
          columns={columns}
          rows={items}
          getRowId={(c) => c.id}
          loading={loading}
          emptyTitle={dict['companies.empty.title']}
          emptyDesc={dict['companies.empty.desc']}
          onRowClick={(c) => router.push(`/${locale}/companies/${c.id}`)}
          page={info.page}
          totalPages={info.totalPages}
          total={info.total}
          onPageChange={setPage}
        />
      )}

      <ConfirmDialog
        open={dialog !== null}
        title={
          dialog?.action === 'suspend'
            ? dict['companies.suspend.title']
            : dict['companies.activate.title']
        }
        message={fmt(
          dialog?.action === 'suspend'
            ? dict['companies.suspend.message']
            : dict['companies.activate.message'],
          { name: dialog?.company.name ?? '' },
        )}
        confirmLabel={
          dialog?.action === 'suspend'
            ? dict['companies.suspend']
            : dict['companies.activate']
        }
        cancelLabel={dict['common.cancel']}
        danger={dialog?.action === 'suspend'}
        busy={statusBusy}
        onConfirm={confirmStatusChange}
        onCancel={() => setDialog(null)}
      />
    </Shell>
  );
}
