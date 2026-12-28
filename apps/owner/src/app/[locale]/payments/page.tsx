'use client';

import { useMemo, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { apiGet } from '@/lib/api';
import { dictValue, fmtCurrency, fmtDate, fmtNumber, getDict, isLocale } from '@/lib/i18n';
import { useApiData } from '@/lib/useApi';
import { extractPagination, type Payment, type PaymentStatus } from '@/lib/types';
import { Shell } from '@/components/Shell';
import { DataTable, type Column } from '@/components/DataTable';
import { PaymentStatusBadge } from '@/components/StatusBadge';
import { Badge } from '@/components/Badge';
import { ErrorState } from '@/components/ErrorState';

const TABS: PaymentStatus[] = ['PENDING', 'UNDER_REVIEW', 'APPROVED', 'REJECTED'];

export default function PaymentsPage() {
  const { locale: rawLocale } = useParams<{ locale: string }>();
  const locale = isLocale(rawLocale) ? rawLocale : 'ar';
  const dict = getDict(locale);
  const router = useRouter();

  const [tab, setTab] = useState<PaymentStatus>('PENDING');
  const [page, setPage] = useState(1);

  const { data, error, loading, reload } = useApiData(
    () => apiGet<unknown>(`/payments?status=${tab}&page=${page}`),
    [tab, page],
  );
  const { items, info } = useMemo(
    () => extractPagination<Payment>(data, page),
    [data, page],
  );

  const columns: Column<Payment>[] = [
    {
      key: 'companyName',
      header: dict['common.company'],
      render: (p) => (
        <span className="font-medium">{p.companyName ?? dict['common.dash']}</span>
      ),
    },
    {
      key: 'plan',
      header: dict['common.plan'],
      render: (p) => p.plan ?? dict['common.dash'],
    },
    {
      key: 'months',
      header: dict['common.months'],
      render: (p) => (p.months != null ? fmtNumber(locale, p.months) : dict['common.dash']),
    },
    {
      key: 'amount',
      header: dict['common.amount'],
      render: (p) => fmtCurrency(locale, p.totalAmount ?? p.amount),
    },
    {
      key: 'reference',
      header: dict['common.reference'],
      render: (p) => (
        <span dir="ltr" className="font-mono text-xs">
          {p.referenceNumber ?? p.reference ?? dict['common.dash']}
        </span>
      ),
    },
    {
      key: 'receipt',
      header: dict['payment.detail.receipt'],
      render: (p) =>
        p.receiptId || p.hasReceipt ? (
          <Badge tone="green">{dict['payments.receipt.attached']}</Badge>
        ) : (
          <Badge tone="gray">{dict['payments.receipt.none']}</Badge>
        ),
    },
    {
      key: 'status',
      header: dict['common.status'],
      render: (p) => <PaymentStatusBadge dict={dict} status={p.status} />,
    },
    {
      key: 'createdAt',
      header: dict['common.created'],
      render: (p) => fmtDate(locale, p.createdAt),
    },
  ];

  return (
    <Shell locale={locale} dict={dict}>
      <div className="mb-6">
        <h1 className="text-2xl font-semibold">{dict['payments.title']}</h1>
        <p className="mt-1 text-sm text-muted">{dict['payments.subtitle']}</p>
      </div>

      <div role="tablist" aria-label={dict['common.status']} className="mb-4 flex flex-wrap gap-2">
        {TABS.map((value) => {
          const active = tab === value;
          const label = dictValue(dict, `payments.status.${value}`) ?? value;
          return (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setTab(value);
                setPage(1);
              }}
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
        <DataTable<Payment>
          locale={locale}
          columns={columns}
          rows={items}
          getRowId={(p) => p.id}
          loading={loading}
          emptyTitle={dict['payments.empty.title']}
          emptyDesc={dict['payments.empty.desc']}
          onRowClick={(p) => router.push(`/${locale}/payments/${p.id}`)}
          page={info.page}
          totalPages={info.totalPages}
          total={info.total}
          onPageChange={setPage}
        />
      )}
    </Shell>
  );
}
