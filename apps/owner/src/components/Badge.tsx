import type { ReactNode } from 'react';

export type BadgeTone = 'teal' | 'green' | 'amber' | 'red' | 'gray' | 'blue';

const toneClasses: Record<BadgeTone, string> = {
  teal: 'bg-primary-soft text-primary',
  green: 'bg-emerald-50 text-emerald-700',
  amber: 'bg-amber-50 text-amber-700',
  red: 'bg-red-50 text-red-700',
  gray: 'bg-slate-100 text-slate-500',
  blue: 'bg-blue-50 text-blue-700',
};

export function Badge({
  tone = 'gray',
  children,
}: {
  tone?: BadgeTone;
  children: ReactNode;
}) {
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${toneClasses[tone]}`}
    >
      {children}
    </span>
  );
}

export function companyStatusTone(status: string | null | undefined): BadgeTone {
  switch (status) {
    case 'ACTIVE':
      return 'green';
    case 'TRIAL':
      return 'amber';
    case 'SUSPENDED':
      return 'red';
    case 'EXPIRED':
      return 'gray';
    default:
      return 'gray';
  }
}

export function paymentStatusTone(status: string | null | undefined): BadgeTone {
  switch (status) {
    case 'PENDING':
      return 'amber';
    case 'UNDER_REVIEW':
      return 'blue';
    case 'APPROVED':
      return 'green';
    case 'REJECTED':
      return 'red';
    default:
      return 'gray';
  }
}

/** Days-until-expiry pill tone (negative = already expired). */
export function expiryTone(days: number | null): BadgeTone {
  if (days === null) return 'gray';
  if (days < 0) return 'red';
  if (days <= 7) return 'red';
  if (days <= 30) return 'amber';
  return 'teal';
}
