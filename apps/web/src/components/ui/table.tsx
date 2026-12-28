'use client';

/**
 * DataTable — server pagination, sortable columns are handled by the parent
 * (the API owns filtering/sorting), optional bulk selection, all five UX
 * states (loading skeleton / error+retry / empty / rows / pagination).
 */
import type { ReactNode } from 'react';
import { Skeleton, EmptyState, ErrorState } from './primitives';

export interface Column<T> {
  key: string;
  label: ReactNode;
  render?: (row: T) => ReactNode;
  className?: string;
  hideOnMobile?: boolean;
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  loading = false,
  error,
  empty,
  page,
  pageCount,
  onPage,
  selectable = false,
  selected = new Set<string>(),
  onToggleRow,
  onToggleAll,
  onRowClick,
  footer,
}: {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  loading?: boolean;
  error?: { message: string; retry?: () => void } | null;
  empty?: { title: string; hint?: string; action?: ReactNode };
  page?: number;
  pageCount?: number;
  onPage?: (page: number) => void;
  selectable?: boolean;
  selected?: Set<string>;
  onToggleRow?: (key: string) => void;
  onToggleAll?: (keys: string[], checked: boolean) => void;
  onRowClick?: (row: T) => void;
  footer?: ReactNode;
}) {
  if (error) {
    return <ErrorState message={error.message} onRetry={error.retry} />;
  }

  if (!loading && rows.length === 0) {
    return <EmptyState title={empty?.title ?? '—'} hint={empty?.hint} action={empty?.action} />;
  }

  const allKeys = rows.map(rowKey);
  const allSelected = allKeys.length > 0 && allKeys.every((k) => selected.has(k));

  return (
    <div className="flex flex-col">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] border-collapse text-sm">
          <thead>
            <tr className="border-b border-line text-xs text-muted">
              {selectable && (
                <th className="w-10 px-3 py-2.5">
                  <input
                    type="checkbox"
                    aria-label="select all"
                    checked={allSelected}
                    onChange={(e) => onToggleAll?.(allKeys, e.target.checked)}
                    className="h-4 w-4 accent-[#0F766E]"
                  />
                </th>
              )}
              {columns.map((c) => (
                <th
                  key={c.key}
                  className={`px-3 py-2.5 text-start font-medium ${c.hideOnMobile ? 'hidden lg:table-cell' : ''} ${c.className ?? ''}`}
                >
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading
              ? Array.from({ length: 6 }).map((_, i) => (
                  <tr key={i} className="border-b border-line/60">
                    {selectable && (
                      <td className="px-3 py-3">
                        <Skeleton className="h-4 w-4" />
                      </td>
                    )}
                    {columns.map((c) => (
                      <td key={c.key} className={`px-3 py-3 ${c.hideOnMobile ? 'hidden lg:table-cell' : ''}`}>
                        <Skeleton />
                      </td>
                    ))}
                  </tr>
                ))
              : rows.map((row) => {
                  const key = rowKey(row);
                  return (
                    <tr
                      key={key}
                      onClick={onRowClick ? () => onRowClick(row) : undefined}
                      className={`border-b border-line/60 transition-colors ${onRowClick ? 'cursor-pointer hover:bg-primary-soft/50' : 'hover:bg-base/60'} ${selected.has(key) ? 'bg-primary-soft/40' : ''}`}
                    >
                      {selectable && (
                        <td className="px-3 py-3" onClick={(e) => e.stopPropagation()}>
                          <input
                            type="checkbox"
                            aria-label="select row"
                            checked={selected.has(key)}
                            onChange={() => onToggleRow?.(key)}
                            className="h-4 w-4 accent-[#0F766E]"
                          />
                        </td>
                      )}
                      {columns.map((c) => (
                        <td key={c.key} className={`px-3 py-3 ${c.hideOnMobile ? 'hidden lg:table-cell' : ''} ${c.className ?? ''}`}>
                          {c.render ? c.render(row) : ((row as Record<string, unknown>)[c.key] as ReactNode)}
                        </td>
                      ))}
                    </tr>
                  );
                })}
          </tbody>
        </table>
      </div>

      {(pageCount !== undefined && pageCount > 1 && onPage && page !== undefined) || footer ? (
        <div className="flex flex-wrap items-center justify-between gap-3 px-3 py-3">
          {footer}
          {pageCount !== undefined && pageCount > 1 && onPage && page !== undefined && (
            <Pagination page={page} pageCount={pageCount} onPage={onPage} />
          )}
        </div>
      ) : null}
    </div>
  );
}

export function Pagination({
  page,
  pageCount,
  onPage,
}: {
  page: number;
  pageCount: number;
  onPage: (page: number) => void;
}) {
  return (
    <nav className="flex items-center gap-1.5" aria-label="pagination">
      <button
        onClick={() => onPage(page - 1)}
        disabled={page <= 1}
        aria-label="previous page"
        className="h-8 rounded-lg border border-line px-2.5 text-xs text-muted transition-colors hover:bg-base disabled:opacity-40"
      >
        ‹
      </button>
      <span className="px-1 text-xs text-muted tabular-nums">
        {page} / {pageCount}
      </span>
      <button
        onClick={() => onPage(page + 1)}
        disabled={page >= pageCount}
        aria-label="next page"
        className="h-8 rounded-lg border border-line px-2.5 text-xs text-muted transition-colors hover:bg-base disabled:opacity-40"
      >
        ›
      </button>
    </nav>
  );
}
