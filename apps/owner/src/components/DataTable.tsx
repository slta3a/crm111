'use client';

import type { ReactNode } from 'react';
import { EmptyState } from './EmptyState';
import { Skeleton } from './Skeleton';
import { fmt, fmtNumber, getDict } from '@/lib/i18n';
import type { Locale } from '@/lib/i18n';

export interface Column<T> {
  key: string;
  header: ReactNode;
  className?: string;
  render?: (row: T) => ReactNode;
}

interface DataTableProps<T> {
  locale: Locale;
  columns: Column<T>[];
  rows: T[];
  getRowId: (row: T, index: number) => string | number;
  loading?: boolean;
  emptyTitle: string;
  emptyDesc?: string;
  onRowClick?: (row: T) => void;
  page?: number;
  totalPages?: number;
  total?: number;
  onPageChange?: (page: number) => void;
  skeletonRows?: number;
}

/**
 * Dense console table: card container, horizontal scroll on narrow viewports,
 * skeleton loading, empty state, server pagination footer.
 */
export function DataTable<T>({
  locale,
  columns,
  rows,
  getRowId,
  loading = false,
  emptyTitle,
  emptyDesc,
  onRowClick,
  page = 1,
  totalPages = 1,
  total,
  onPageChange,
  skeletonRows = 6,
}: DataTableProps<T>) {
  const dict = getDict(locale);
  const totalLabel = total ?? rows.length;
  const showPagination =
    Boolean(onPageChange) && (totalPages > 1 || totalLabel > 0 || page > 1);

  if (!loading && rows.length === 0) {
    return (
      <div className="rounded-xl border border-line bg-card">
        <EmptyState title={emptyTitle} description={emptyDesc} />
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-xl border border-line bg-card">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[680px] text-sm">
          <thead>
            <tr className="border-b border-line bg-base/60">
              {columns.map((col) => (
                <th
                  key={col.key}
                  scope="col"
                  className={`whitespace-nowrap px-4 py-3 text-start text-xs font-medium text-muted ${
                    col.className ?? ''
                  }`}
                >
                  {col.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading
              ? Array.from({ length: skeletonRows }).map((_, i) => (
                  <tr key={i} className="border-b border-line last:border-0">
                    {columns.map((col) => (
                      <td key={col.key} className="px-4 py-3.5">
                        <Skeleton className="h-4 w-24" />
                      </td>
                    ))}
                  </tr>
                ))
              : rows.map((row, i) => (
                  <tr
                    key={getRowId(row, i)}
                    onClick={onRowClick ? () => onRowClick(row) : undefined}
                    onKeyDown={
                      onRowClick
                        ? (e) => {
                            if (e.key === 'Enter') onRowClick(row);
                          }
                        : undefined
                    }
                    tabIndex={onRowClick ? 0 : undefined}
                    className={`border-b border-line last:border-0 ${
                      onRowClick
                        ? 'cursor-pointer outline-none transition-colors hover:bg-primary-soft/50 focus-visible:bg-primary-soft'
                        : ''
                    }`}
                  >
                    {columns.map((col) => (
                      <td
                        key={col.key}
                        className={`whitespace-nowrap px-4 py-3.5 ${col.className ?? ''}`}
                      >
                        {col.render
                          ? col.render(row)
                          : ((row as Record<string, unknown>)[col.key] as ReactNode) ??
                            dict['common.dash']}
                      </td>
                    ))}
                  </tr>
                ))}
          </tbody>
        </table>
      </div>
      {showPagination ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-3">
          <p className="text-xs text-muted">
            {fmt(dict['common.total'], { total: fmtNumber(locale, totalLabel) })}
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onPageChange?.(page - 1)}
              disabled={page <= 1}
              className="inline-flex h-9 items-center gap-1 rounded-lg border border-line px-3 text-xs font-medium text-muted transition-colors hover:bg-base disabled:cursor-not-allowed disabled:opacity-50"
            >
              <svg
                className="h-3.5 w-3.5 rtl:rotate-180"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M15 18l-6-6 6-6" />
              </svg>
              {dict['common.previous']}
            </button>
            <span className="text-xs text-muted">
              {fmt(dict['common.page'], {
                page: fmtNumber(locale, page),
                total: fmtNumber(locale, totalPages),
              })}
            </span>
            <button
              type="button"
              onClick={() => onPageChange?.(page + 1)}
              disabled={page >= totalPages}
              className="inline-flex h-9 items-center gap-1 rounded-lg border border-line px-3 text-xs font-medium text-muted transition-colors hover:bg-base disabled:cursor-not-allowed disabled:opacity-50"
            >
              {dict['common.next']}
              <svg
                className="h-3.5 w-3.5 rtl:rotate-180"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M9 6l6 6-6 6" />
              </svg>
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
