'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { apiGet, apiPost } from '@/lib/api';
import {
  fmt,
  fmtCurrency,
  fmtDate,
  fmtDateTime,
  fmtNumber,
  fmtStorage,
  getDict,
  isLocale,
  pick,
} from '@/lib/i18n';
import { useApiData } from '@/lib/useApi';
import type { CompanyDetail } from '@/lib/types';
import { Shell } from '@/components/Shell';
import { DataTable, type Column } from '@/components/DataTable';
import { CompanyStatusBadge, PaymentStatusBadge } from '@/components/StatusBadge';
import { Badge, expiryTone } from '@/components/Badge';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { SpinnerButton } from '@/components/SpinnerButton';
import { ErrorState } from '@/components/ErrorState';
import { Skeleton } from '@/components/Skeleton';
import { useToast } from '@/components/Toast';
import { daysUntil } from '@/lib/i18n';
import type { CompanyUser, Payment } from '@/lib/types';

export default function CompanyDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { locale: rawLocale } = useParams<{ locale: string }>();
  const locale = isLocale(rawLocale) ? rawLocale : 'ar';
  const dict = getDict(locale);
  const router = useRouter();
  const toast = useToast();

  const { data, error, loading, reload } = useApiData<CompanyDetail>(
    () => apiGet<CompanyDetail>(`/companies/${id}`),
    [id],
  );
  const company = data ?? null;

  const [dialogAction, setDialogAction] = useState<'suspend' | 'activate' | null>(null);
  const [statusBusy, setStatusBusy] = useState(false);

  async function confirmStatusChange() {
    if (!company || !dialogAction) return;
    setStatusBusy(true);
    try {
      await apiPost(`/companies/${company.id}/status`, {
        status: dialogAction === 'suspend' ? 'SUSPENDED' : 'ACTIVE',
      });
      toast.push(
        dialogAction === 'suspend'
          ? dict['companies.suspended.toast']
          : dict['companies.activated.toast'],
      );
      setDialogAction(null);
      reload();
    } catch {
      toast.push(dict['common.unexpected'], 'error');
      setDialogAction(null);
    } finally {
      setStatusBusy(false);
    }
  }

  const plan =
    company?.subscription?.plan ??
    company?.subscription?.planName ??
    company?.plan ??
    dict['common.dash'];
  const expiresAt =
    company?.subscription?.expiresAt ?? company?.expiresAt ?? null;
  const ownerEmail = company?.ownerEmail ?? company?.email ?? null;
  const usersCount = company?.usage?.users ?? company?.users?.length ?? null;
  const unitsCount = pick(company?.usage?.units, company?.units);
  const storageMb = pick(company?.usage?.storageMb, company?.storageMb);
  const users = useMemo(() => company?.users ?? [], [company]);
  const payments = useMemo(() => company?.payments ?? [], [company]);

  const userColumns: Column<CompanyUser>[] = [
    {
      key: 'name',
      header: dict['common.name'],
      render: (u) => u.fullName ?? u.name ?? dict['common.dash'],
    },
    {
      key: 'email',
      header: dict['common.email'],
      render: (u) => (
        <span dir="ltr" className="text-muted">
          {u.email ?? dict['common.dash']}
        </span>
      ),
    },
    {
      key: 'role',
      header: dict['common.role'],
      render: (u) => u.role ?? dict['common.dash'],
    },
    {
      key: 'createdAt',
      header: dict['common.created'],
      render: (u) => fmtDate(locale, u.createdAt),
    },
  ];

  const paymentColumns: Column<Payment>[] = [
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
      render: (p) => fmtCurrency(locale, pick(p.totalAmount, p.amount)),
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

  if (error) {
    return (
      <Shell locale={locale} dict={dict}>
        <div className="rounded-xl border border-line bg-card">
          <ErrorState
            title={dict['companies.notFound']}
            description={error}
            onRetry={reload}
            retryLabel={dict['common.retry']}
          />
        </div>
      </Shell>
    );
  }

  return (
    <Shell locale={locale} dict={dict}>
      <div className="mb-6">
        <Link
          href={`/${locale}/companies`}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted hover:text-primary"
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
          {dict['common.back']}
        </Link>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-semibold">
              {loading && !company ? (
                <Skeleton className="inline-block h-7 w-48 align-middle" />
              ) : (
                company?.name ?? dict['common.dash']
              )}
            </h1>
            {company ? <CompanyStatusBadge dict={dict} status={company.status} /> : null}
          </div>
          {company ? (
            company.status === 'SUSPENDED' ? (
              <SpinnerButton variant="secondary" onClick={() => setDialogAction('activate')}>
                {dict['companies.activate']}
              </SpinnerButton>
            ) : (
              <SpinnerButton
                variant="secondary"
                className="!text-danger hover:!bg-red-50"
                onClick={() => setDialogAction('suspend')}
              >
                {dict['companies.suspend']}
              </SpinnerButton>
            )
          ) : null}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        {/* Info */}
        <section className="rounded-xl border border-line bg-card p-5">
          <h2 className="mb-2 text-base font-semibold">{dict['company.detail.info']}</h2>
          <dl>
            <InfoRow label={dict['company.detail.owner']} value={company?.ownerName ?? dict['common.dash']} />
            <InfoRow
              label={dict['common.email']}
              value={
                ownerEmail ? (
                  <span dir="ltr">{ownerEmail}</span>
                ) : (
                  dict['common.dash']
                )
              }
            />
            <InfoRow
              label={dict['common.phone']}
              value={
                company?.phone ? (
                  <span dir="ltr">{company.phone}</span>
                ) : (
                  dict['common.dash']
                )
              }
            />
            <InfoRow label={dict['common.created']} value={fmtDate(locale, company?.createdAt)} />
          </dl>
        </section>

        {/* Subscription */}
        <section className="rounded-xl border border-line bg-card p-5">
          <h2 className="mb-2 text-base font-semibold">{dict['company.detail.subscription']}</h2>
          <dl>
            <InfoRow label={dict['common.plan']} value={plan} />
            <InfoRow
              label={dict['common.status']}
              value={company ? <CompanyStatusBadge dict={dict} status={company.status} /> : dict['common.dash']}
            />
            <InfoRow
              label={dict['common.expires']}
              value={
                <span className="inline-flex items-center gap-2">
                  {fmtDate(locale, expiresAt)}
                  {expiresAt ? (
                    <Badge tone={expiryTone(daysUntil(expiresAt))}>
                      {daysUntil(expiresAt) !== null && daysUntil(expiresAt)! < 0
                        ? dict['dashboard.expiring.expired']
                        : fmt(dict['dashboard.expiring.daysLeft'], {
                            days: Math.max(0, daysUntil(expiresAt) ?? 0),
                          })}
                    </Badge>
                  ) : null}
                </span>
              }
            />
            {company?.subscription?.months != null ? (
              <InfoRow
                label={dict['common.months']}
                value={fmtNumber(locale, company.subscription.months)}
              />
            ) : null}
          </dl>
        </section>

        {/* Usage */}
        <section className="rounded-xl border border-line bg-card p-5">
          <h2 className="mb-2 text-base font-semibold">{dict['company.detail.usage']}</h2>
          <dl>
            <InfoRow
              label={dict['common.users']}
              value={fmtNumber(locale, usersCount ?? 0)}
            />
            <InfoRow
              label={dict['common.units']}
              value={fmtNumber(locale, unitsCount ?? 0)}
            />
            <InfoRow label={dict['common.storage']} value={fmtStorage(locale, storageMb)} />
          </dl>
        </section>
      </div>

      {/* Users */}
      <section className="mt-6">
        <h2 className="mb-3 text-base font-semibold">{dict['company.detail.users']}</h2>
        <DataTable<CompanyUser>
          locale={locale}
          columns={userColumns}
          rows={users}
          getRowId={(u, i) => u.id ?? i}
          loading={loading && !company}
          emptyTitle={dict['company.detail.users.empty']}
        />
      </section>

      {/* Payments */}
      <section className="mt-6">
        <h2 className="mb-3 text-base font-semibold">{dict['company.detail.payments']}</h2>
        <DataTable<Payment>
          locale={locale}
          columns={paymentColumns}
          rows={payments}
          getRowId={(p, i) => p.id ?? i}
          loading={loading && !company}
          emptyTitle={dict['company.detail.payments.empty']}
          onRowClick={(p) => router.push(`/${locale}/payments/${p.id}`)}
        />
      </section>

      <ConfirmDialog
        open={dialogAction !== null}
        title={
          dialogAction === 'suspend'
            ? dict['companies.suspend.title']
            : dict['companies.activate.title']
        }
        message={fmt(
          dialogAction === 'suspend'
            ? dict['companies.suspend.message']
            : dict['companies.activate.message'],
          { name: company?.name ?? '' },
        )}
        confirmLabel={
          dialogAction === 'suspend'
            ? dict['companies.suspend']
            : dict['companies.activate']
        }
        cancelLabel={dict['common.cancel']}
        danger={dialogAction === 'suspend'}
        busy={statusBusy}
        onConfirm={confirmStatusChange}
        onCancel={() => setDialogAction(null)}
      />
    </Shell>
  );
}

function InfoRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-line py-3 last:border-0">
      <dt className="shrink-0 text-xs font-medium text-muted">{label}</dt>
      <dd className="min-w-0 truncate text-sm font-medium">{value}</dd>
    </div>
  );
}
