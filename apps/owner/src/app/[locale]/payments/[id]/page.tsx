'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { z } from 'zod';
import { apiGet, apiGetBlob, apiPost, errCode } from '@/lib/api';
import {
  fmt,
  fmtCurrency,
  fmtDate,
  fmtDateTime,
  fmtNumber,
  getDict,
  isLocale,
} from '@/lib/i18n';
import { useApiData } from '@/lib/useApi';
import type { Payment } from '@/lib/types';
import { Shell } from '@/components/Shell';
import { PaymentStatusBadge } from '@/components/StatusBadge';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { SpinnerButton } from '@/components/SpinnerButton';
import { ErrorState } from '@/components/ErrorState';
import { EmptyState } from '@/components/EmptyState';
import { Skeleton } from '@/components/Skeleton';
import { useToast } from '@/components/Toast';

export default function PaymentDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { locale: rawLocale } = useParams<{ locale: string }>();
  const locale = isLocale(rawLocale) ? rawLocale : 'ar';
  const dict = getDict(locale);
  const router = useRouter();
  const toast = useToast();

  const { data, error, loading, reload } = useApiData<Payment>(
    () => apiGet<Payment>(`/payments/${id}`),
    [id],
  );
  const payment = data ?? null;

  const [approveOpen, setApproveOpen] = useState(false);
  const [approveBusy, setApproveBusy] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectBusy, setRejectBusy] = useState(false);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<{ url: string; type: string } | null>(null);
  const [receiptLoading, setReceiptLoading] = useState(false);
  const [receiptError, setReceiptError] = useState<string | null>(null);

  // Revoke the previous object URL whenever it is replaced / on unmount.
  useEffect(
    () => () => {
      if (receipt) URL.revokeObjectURL(receipt.url);
    },
    [receipt],
  );

  const receiptId = payment?.receiptId ?? null;
  const hasReceipt = Boolean(receiptId) || payment?.hasReceipt === true;

  async function loadReceipt() {
    if (receiptLoading || receipt) return;
    setReceiptLoading(true);
    setReceiptError(null);
    try {
      const blob = await apiGetBlob(
        `/payments/${id}/receipt${
          receiptId ? `?receiptId=${encodeURIComponent(receiptId)}` : ''
        }`,
      );
      setReceipt({ url: URL.createObjectURL(blob), type: blob.type || 'application/octet-stream' });
    } catch (err) {
      setReceiptError(errCode(err));
    } finally {
      setReceiptLoading(false);
    }
  }

  async function confirmApprove() {
    setApproveBusy(true);
    try {
      await apiPost(`/payments/${id}/approve`);
      toast.push(dict['payment.detail.approved.toast']);
      setApproveOpen(false);
      router.replace(`/${locale}/payments`);
    } catch {
      toast.push(dict['common.unexpected'], 'error');
      setApproveOpen(false);
    } finally {
      setApproveBusy(false);
    }
  }

  const reasonSchema = z.string().trim().min(3, dict['payment.detail.reasonRequired']);

  async function confirmReject() {
    const parsed = reasonSchema.safeParse(reason);
    if (!parsed.success) {
      setReasonError(parsed.error.issues[0]?.message ?? dict['payment.detail.reasonRequired']);
      return;
    }
    setReasonError(null);
    setRejectBusy(true);
    try {
      await apiPost(`/payments/${id}/reject`, { reason: parsed.data });
      toast.push(dict['payment.detail.rejected.toast']);
      setRejectOpen(false);
      router.replace(`/${locale}/payments`);
    } catch {
      toast.push(dict['common.unexpected'], 'error');
      setRejectOpen(false);
    } finally {
      setRejectBusy(false);
    }
  }

  const breakdown = useMemo(() => {
    const rows: { label: string; value: string; strong?: boolean }[] = [];
    const snap = (payment?.discountSnapshot ?? {}) as Record<string, unknown>;
    const num = (v: unknown): number | undefined =>
      typeof v === 'number' && !Number.isNaN(v) ? v : undefined;
    const base =
      num(snap.basePrice) ?? num(snap.planPrice) ?? num(snap.monthlyPrice) ?? num(snap.pricePerMonth);
    const months = num(snap.months) ?? payment?.months ?? undefined;
    const subtotal =
      num(snap.subtotal) ??
      num(snap.totalBeforeDiscount) ??
      num(snap.priceBeforeDiscount) ??
      (base !== undefined && months !== undefined ? base * months : undefined);
    const percent = num(snap.discountPercent) ?? num(snap.percentOff);
    const discountAmount = num(snap.discountAmount) ?? num(snap.discountEgp);
    const total =
      num(snap.total) ?? num(snap.totalAmount) ?? num(snap.amount) ?? payment?.amount ?? undefined;
    if (base !== undefined) {
      rows.push({ label: dict['payment.detail.basePrice'], value: fmtCurrency(locale, base) });
    }
    if (months !== undefined) {
      rows.push({ label: dict['common.months'], value: fmtNumber(locale, months) });
    }
    if (subtotal !== undefined) {
      rows.push({ label: dict['payment.detail.subtotal'], value: fmtCurrency(locale, subtotal) });
    }
    if (percent !== undefined) {
      rows.push({
        label: dict['payment.detail.discountPercent'],
        value: `${fmtNumber(locale, percent)}%`,
      });
    }
    if (discountAmount !== undefined) {
      rows.push({
        label: dict['payment.detail.discountAmount'],
        value: `− ${fmtCurrency(locale, discountAmount)}`,
      });
    }
    if (total !== undefined) {
      rows.push({
        label: dict['payment.detail.total'],
        value: fmtCurrency(locale, total),
        strong: true,
      });
    }
    if (rows.length === 0) {
      for (const [key, value] of Object.entries(snap)) {
        if (value === null || typeof value === 'object') continue;
        rows.push({ label: key, value: String(value) });
      }
    }
    return rows;
  }, [payment, locale, dict]);

  if (error) {
    return (
      <Shell locale={locale} dict={dict}>
        <div className="rounded-xl border border-line bg-card">
          <ErrorState
            title={dict['payment.detail.notFound']}
            description={error}
            onRetry={reload}
            retryLabel={dict['common.retry']}
          />
        </div>
      </Shell>
    );
  }

  const reviewable = payment?.status === 'PENDING' || payment?.status === 'UNDER_REVIEW';

  return (
    <Shell locale={locale} dict={dict}>
      <div className="mb-6">
        <Link
          href={`/${locale}/payments`}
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
          <h1 className="text-2xl font-semibold">{dict['payment.detail.title']}</h1>
          {payment ? <PaymentStatusBadge dict={dict} status={payment.status} /> : null}
        </div>
      </div>

      {loading && !payment ? (
        <div className="space-y-4">
          <Skeleton className="h-44 w-full rounded-xl" />
          <Skeleton className="h-64 w-full rounded-xl" />
        </div>
      ) : payment ? (
        <>
          <div className="grid gap-4 lg:grid-cols-2">
            {/* Payment facts */}
            <section className="rounded-xl border border-line bg-card p-5">
              <dl>
                <InfoRow
                  label={dict['common.company']}
                  value={
                    payment.companyId ? (
                      <Link
                        href={`/${locale}/companies/${payment.companyId}`}
                        className="text-primary hover:underline"
                      >
                        {payment.companyName ?? payment.companyId}
                      </Link>
                    ) : (
                      payment.companyName ?? dict['common.dash']
                    )
                  }
                />
                <InfoRow label={dict['common.plan']} value={payment.plan ?? dict['common.dash']} />
                <InfoRow
                  label={dict['common.months']}
                  value={
                    payment.months != null
                      ? fmtNumber(locale, payment.months)
                      : dict['common.dash']
                  }
                />
                <InfoRow
                  label={dict['common.reference']}
                  value={
                    payment.referenceNumber ?? payment.reference ? (
                      <span dir="ltr" className="font-mono text-xs">
                        {payment.referenceNumber ?? payment.reference}
                      </span>
                    ) : (
                      dict['common.dash']
                    )
                  }
                />
                <InfoRow
                  label={dict['common.created']}
                  value={fmtDateTime(locale, payment.createdAt)}
                />
                {payment.reviewedAt ? (
                  <InfoRow
                    label={dict['payment.detail.reviewedAt']}
                    value={fmtDateTime(locale, payment.reviewedAt)}
                  />
                ) : null}
                {payment.status === 'REJECTED' && payment.reason ? (
                  <InfoRow label={dict['payment.detail.reasonLabel']} value={payment.reason} />
                ) : null}
              </dl>
            </section>

            {/* Breakdown */}
            <section className="rounded-xl border border-line bg-card p-5">
              <h2 className="mb-2 text-base font-semibold">
                {dict['payment.detail.breakdown']}
              </h2>
              {breakdown.length > 0 ? (
                <dl>
                  {breakdown.map((row) => (
                    <div
                      key={row.label}
                      className={`flex items-center justify-between gap-4 border-b border-line py-3 last:border-0 ${
                        row.strong ? 'text-base font-semibold' : 'text-sm'
                      }`}
                    >
                      <dt className={`text-xs ${row.strong ? 'text-ink' : 'font-medium text-muted'}`}>
                        {row.label}
                      </dt>
                      <dd className="tabular-nums">{row.value}</dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <EmptyState compact title={dict['common.dash']} />
              )}
            </section>
          </div>

          {/* Receipt viewer */}
          <section className="mt-6 rounded-xl border border-line bg-card">
            <h2 className="border-b border-line p-5 text-base font-semibold">
              {dict['payment.detail.receipt']}
            </h2>
            {!hasReceipt ? (
              <EmptyState
                compact
                title={dict['payment.detail.noReceipt.title']}
                description={dict['payment.detail.noReceipt.desc']}
              />
            ) : (
              <div className="p-5">
                {receiptError ? (
                  <ErrorState
                    title={dict['common.unexpected']}
                    description={receiptError}
                    onRetry={loadReceipt}
                    retryLabel={dict['common.retry']}
                  />
                ) : receipt ? (
                  <div>
                    <div className="mb-3 flex justify-end">
                      <a
                        href={receipt.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs font-medium text-primary hover:underline"
                      >
                        {dict['payment.detail.openNewTab']}
                      </a>
                    </div>
                    {receipt.type.startsWith('image/') ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={receipt.url}
                        alt={dict['payment.detail.receipt']}
                        className="mx-auto max-h-[560px] w-auto max-w-full rounded-lg border border-line"
                      />
                    ) : receipt.type.includes('pdf') ? (
                      <iframe
                        src={receipt.url}
                        title={dict['payment.detail.receipt']}
                        className="h-[560px] w-full rounded-lg border border-line"
                      />
                    ) : (
                      <p className="text-sm text-muted" dir="ltr">
                        {receipt.type}
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="flex justify-center py-6">
                    <SpinnerButton
                      variant="secondary"
                      onClick={loadReceipt}
                      loading={receiptLoading}
                    >
                      {receiptLoading
                        ? dict['payment.detail.loadingReceipt']
                        : dict['payment.detail.viewReceipt']}
                    </SpinnerButton>
                  </div>
                )}
              </div>
            )}
          </section>

          {reviewable ? (
            <div className="mt-6 flex flex-wrap gap-2">
              <SpinnerButton onClick={() => setApproveOpen(true)}>
                {dict['payment.detail.approve']}
              </SpinnerButton>
              <SpinnerButton
                variant="secondary"
                className="!text-danger hover:!bg-red-50"
                onClick={() => setRejectOpen(true)}
              >
                {dict['payment.detail.reject']}
              </SpinnerButton>
            </div>
          ) : null}
        </>
      ) : null}

      <ConfirmDialog
        open={approveOpen}
        title={dict['payment.detail.approve.title']}
        message={fmt(dict['payment.detail.approve.message'], {
          company: payment?.companyName ?? dict['common.company'],
        })}
        confirmLabel={dict['payment.detail.approve']}
        cancelLabel={dict['common.cancel']}
        busy={approveBusy}
        onConfirm={confirmApprove}
        onCancel={() => setApproveOpen(false)}
      />

      <ConfirmDialog
        open={rejectOpen}
        title={dict['payment.detail.reject.title']}
        message={dict['payment.detail.reject.message']}
        confirmLabel={dict['payment.detail.reject']}
        cancelLabel={dict['common.cancel']}
        danger
        busy={rejectBusy}
        onConfirm={confirmReject}
        onCancel={() => {
          setRejectOpen(false);
          setReasonError(null);
        }}
      >
        <div className="mt-4">
          <label
            htmlFor="reject-reason"
            className="mb-1.5 block text-xs font-medium text-muted"
          >
            {dict['payment.detail.reasonLabel']}
          </label>
          <textarea
            id="reject-reason"
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={dict['payment.detail.reasonPlaceholder']}
            className={`w-full rounded-lg border px-3 py-2 text-sm outline-none transition-colors focus:ring-2 focus:ring-primary/40 ${
              reasonError ? 'border-danger' : 'border-line'
            }`}
          />
          {reasonError ? (
            <p className="mt-1 text-xs text-danger">{reasonError}</p>
          ) : null}
        </div>
      </ConfirmDialog>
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
