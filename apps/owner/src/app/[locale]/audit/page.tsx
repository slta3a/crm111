'use client';

import { useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import { apiGet } from '@/lib/api';
import { fmtDateTime, getDict, isLocale } from '@/lib/i18n';
import { useApiData } from '@/lib/useApi';
import { extractPagination, type AuditEntry } from '@/lib/types';
import { Shell } from '@/components/Shell';
import { DataTable, type Column } from '@/components/DataTable';
import { ErrorState } from '@/components/ErrorState';

export default function AuditPage() {
  const { locale: rawLocale } = useParams<{ locale: string }>();
  const locale = isLocale(rawLocale) ? rawLocale : 'ar';
  const dict = getDict(locale);
  const [page, setPage] = useState(1);

  const { data, error, loading, reload } = useApiData(
    () => apiGet<unknown>(`/audit?page=${page}`),
    [page],
  );
  const { items, info } = useMemo(
    () => extractPagination<AuditEntry>(data, page),
    [data, page],
  );

  const columns: Column<AuditEntry>[] = [
    {
      key: 'action',
      header: dict['common.action'],
      render: (a) => (
        <span dir="ltr" className="font-mono text-xs font-medium">
          {a.action}
        </span>
      ),
    },
    {
      key: 'entity',
      header: dict['common.entity'],
      render: (a) => a.entityLabel ?? a.entity ?? a.entityId ?? dict['common.dash'],
    },
    {
      key: 'actor',
      header: dict['common.actor'],
      render: (a) => (
        <span dir="ltr" className="text-muted">
          {a.actorEmail ?? a.actorName ?? dict['common.dash']}
        </span>
      ),
    },
    {
      key: 'ip',
      header: dict['common.ip'],
      render: (a) => (
        <span dir="ltr" className="font-mono text-xs text-muted">
          {a.ip ?? dict['common.dash']}
        </span>
      ),
    },
    {
      key: 'createdAt',
      header: dict['common.time'],
      render: (a) => fmtDateTime(locale, a.createdAt),
    },
  ];

  return (
    <Shell locale={locale} dict={dict}>
      <div className="mb-6">
        <h1 className="text-2xl font-semibold">{dict['audit.title']}</h1>
        <p className="mt-1 text-sm text-muted">{dict['audit.subtitle']}</p>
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
        <DataTable<AuditEntry>
          locale={locale}
          columns={columns}
          rows={items}
          getRowId={(a, i) => String(a.id ?? i)}
          loading={loading}
          emptyTitle={dict['audit.empty.title']}
          emptyDesc={dict['audit.empty.desc']}
          page={info.page}
          totalPages={info.totalPages}
          total={info.total}
          onPageChange={setPage}
        />
      )}
    </Shell>
  );
}
