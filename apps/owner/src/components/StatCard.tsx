import type { ReactNode } from 'react';

export function StatCard({
  label,
  value,
  hint,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
}) {
  return (
    <div className="rounded-xl border border-line bg-card p-5">
      <p className="text-xs font-medium text-muted">{label}</p>
      <p className="kpi-number mt-1.5">{value}</p>
      {hint ? <p className="mt-1 text-xs text-muted">{hint}</p> : null}
    </div>
  );
}

export function StatCardSkeleton() {
  return (
    <div className="rounded-xl border border-line bg-card p-5">
      <div className="h-3 w-24 animate-pulse rounded bg-line/70" />
      <div className="mt-3 h-7 w-16 animate-pulse rounded bg-line/70" />
    </div>
  );
}
