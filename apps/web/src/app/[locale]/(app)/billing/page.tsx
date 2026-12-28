'use client';

/**
 * Billing — current subscription & usage, plan grid with live transparent
 * pricing preview (discount engine runs server-side), the manual InstaPay
 * flow (instructions → payment → receipt upload → owner review) and the
 * payments history.
 */
import { useEffect, useRef, useState } from 'react';
import { apiGet, apiPost, apiUpload, errCode } from '@/lib/api';
import { getT, type Locale } from '@/lib/i18n';
import { useApi } from '@/lib/useApi';
import { egp, formatDate, formatBytes, formatNumber } from '@/lib/format';
import { Button, Card, Field, Input, KpiCard, Skeleton, StatusBadge } from '@/components/ui/primitives';
import { Modal, useToast } from '@/components/ui/overlays';

interface PlanDto {
  id: string;
  code: string;
  nameAr: string;
  nameEn: string;
  monthlyPriceEgp: number;
  userLimit: number;
  unitLimit: number;
  unitLimitLabel: string;
  allowExtraUsers: boolean;
  extraUserPriceEgp: number;
}

interface PreviewDto {
  planMonthlyEgp: number;
  months: number;
  users: number;
  extraUsers: number;
  extraUserFeeMonthlyEgp: number;
  subtotalEgp: number;
  durationDiscountPct: number;
  volumeDiscountPct: number;
  appliedDiscountPct: number;
  discountEgp: number;
  totalEgp: number;
  firstTimeDiscountApplied: boolean;
}

interface SubscriptionDto {
  status: string;
  plan: PlanDto | null;
  startedAt?: string | null;
  expiresAt?: string | null;
  trialEndsAt?: string | null;
  usage: { users: number; userLimit: number; units: number; unitLimit: number; unitLimitLabel: string; storageBytes: number; importExportUsed: number; importExportLimit: number | null };
}

interface PaymentDto {
  id: string;
  status: 'PENDING' | 'UNDER_REVIEW' | 'APPROVED' | 'REJECTED' | 'CANCELLED';
  amountEgp: number;
  durationMonths: number;
  planNameAr: string;
  planNameEn: string;
  referenceNumber?: string | null;
  rejectionReason?: string | null;
  createdAt: string;
}

const PAYMENT_STATUS_COLORS: Record<string, { bg: string; text: string }> = {
  PENDING: { bg: '#FFFBEB', text: '#B45309' },
  UNDER_REVIEW: { bg: '#EEF2FF', text: '#4338CA' },
  APPROVED: { bg: '#ECFDF5', text: '#047857' },
  REJECTED: { bg: '#FEF2F2', text: '#B91C1C' },
  CANCELLED: { bg: '#F8FAFC', text: '#64748B' },
};

export default function BillingPage({ params }: { params: { locale: string } }) {
  const locale: Locale = params.locale === 'en' ? 'en' : 'ar';
  const t = getT(locale);
  const toast = useToast();

  const plans = useApi<{ items: PlanDto[] }>('/billing/plans');
  const subscription = useApi<SubscriptionDto>('/billing/subscription');
  const payments = useApi<{ items: PaymentDto[] }>('/billing/payments');
  const instapay = useApi<{ configured: boolean; accountName: string | null; accountNumber: string | null; bankName: string | null; steps: string[] }>('/billing/instapay');

  const [selectedPlan, setSelectedPlan] = useState<PlanDto | null>(null);
  const [months, setMonths] = useState<1 | 6 | 12>(1);
  const [preview, setPreview] = useState<PreviewDto | null>(null);
  const [reference, setReference] = useState('');
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [paying, setPaying] = useState(false);
  const paymentIdRef = useRef<string | null>(null);

  // live preview whenever plan/months change
  useEffect(() => {
    if (!selectedPlan) return;
    let cancelled = false;
    apiPost<PreviewDto>('/billing/preview', { planId: selectedPlan.id, months })
      .then((p) => !cancelled && setPreview(p))
      .catch(() => !cancelled && setPreview(null));
    return () => {
      cancelled = true;
    };
  }, [selectedPlan, months]);

  const createPayment = async () => {
    if (!selectedPlan) return;
    setPaying(true);
    try {
      const res = await apiPost<{ id: string }>('/billing/payments', {
        planId: selectedPlan.id,
        months,
        referenceNumber: reference || undefined,
      });
      paymentIdRef.current = res.id;
      toast.success(t('billing.paymentCreated'));
      payments.reload();
      if (receiptFile) {
        await apiUpload(`/billing/payments/${res.id}/receipt`, 'file', receiptFile);
        toast.success(t('billing.receiptUploaded'));
        setReceiptFile(null);
      }
    } catch (err) {
      const code = errCode(err);
      if (code === 'PAYMENT_PENDING') toast.error(t('billing.pendingExists'));
      else toast.error(t('error.UNEXPECTED'));
    } finally {
      setPaying(false);
    }
  };

  const uploadReceipt = async (paymentId: string, file: File) => {
    try {
      await apiUpload(`/billing/payments/${paymentId}/receipt`, 'file', file);
      toast.success(t('billing.receiptUploaded'));
      payments.reload();
    } catch (err) {
      const code = errCode(err);
      toast.error(code === 'INVALID_FILE_TYPE' ? t('billing.invalidFile') : t('error.UNEXPECTED'));
    }
  };

  const cancelPayment = async (id: string) => {
    try {
      await apiPost(`/billing/payments/${id}/cancel`);
      toast.success(t('common.deleted'));
      payments.reload();
    } catch {
      toast.error(t('error.UNEXPECTED'));
    }
  };

  const sub = subscription.data;

  return (
    <div className="flex flex-col gap-4">
      <header>
        <h1 className="text-xl font-bold text-ink">{t('billing.title')}</h1>
        <p className="mt-0.5 text-xs text-muted">{t('billing.subtitle')}</p>
      </header>

      {/* ------------------------- current subscription ------------------------ */}
      {subscription.loading || !sub ? (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-24 rounded-xl" />)}</div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            <KpiCard
              label={t('billing.status')}
              value={t(`billing.st.${sub.status}`)}
              hint={sub.expiresAt ? `${t('billing.expires')} ${formatDate(sub.expiresAt, locale)}` : sub.trialEndsAt ? `${t('billing.trialEnds')} ${formatDate(sub.trialEndsAt, locale)}` : undefined}
            />
            <KpiCard label={t('billing.plan')} value={sub.plan ? (locale === 'ar' ? sub.plan.nameAr : sub.plan.nameEn) : '—'} />
            <KpiCard
              label={t('billing.usersUsage')}
              value={`${formatNumber(sub.usage.users, locale)} / ${formatNumber(sub.usage.userLimit, locale)}`}
            />
            <KpiCard
              label={t('billing.unitsUsage')}
              value={`${formatNumber(sub.usage.units, locale)} / ${sub.usage.unitLimit === -1 ? t('units.unlimited') : formatNumber(sub.usage.unitLimit, locale)}`}
            />
          </div>
          <div className="flex flex-wrap gap-3 text-xs text-muted">
            <span>{t('billing.storage')}: <strong className="text-ink">{formatBytes(sub.usage.storageBytes)}</strong></span>
            <span>
              {t('billing.importExport')}: <strong className="text-ink tabular-nums">
                {sub.usage.importExportLimit === null ? t('units.unlimited') : `${sub.usage.importExportUsed}/${sub.usage.importExportLimit}`}
              </strong>
            </span>
          </div>
        </>
      )}

      {/* -------------------------------- plans -------------------------------- */}
      {plans.loading ? (
        <div className="grid gap-4 md:grid-cols-3">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-72 rounded-xl" />)}</div>
      ) : (
        <div className="grid gap-4 md:grid-cols-3">
          {(plans.data?.items ?? []).map((plan) => {
            const selected = selectedPlan?.id === plan.id;
            const current = sub?.plan?.id === plan.id;
            return (
              <Card key={plan.id} className={selected ? 'border-primary ring-2 ring-primary/20' : ''}>
                <div className="flex items-start justify-between gap-2">
                  <h2 className="text-sm font-bold text-ink">{locale === 'ar' ? plan.nameAr : plan.nameEn}</h2>
                  {current && <StatusBadge label={t('billing.current')} palette={{ bg: '#ECFDF5', text: '#047857' }} />}
                </div>
                <p className="mt-3">
                  <span className="kpi-number !text-2xl">{formatNumber(plan.monthlyPriceEgp, locale)}</span>
                  <span className="text-xs text-muted"> {t('billing.egpMonth')}</span>
                </p>
                <ul className="mt-3 flex flex-col gap-1.5 text-xs text-muted">
                  <li>✓ {formatNumber(plan.userLimit, locale)} {t('billing.users')}</li>
                  <li>✓ {plan.unitLimit === -1 ? t('units.unlimited') : formatNumber(plan.unitLimit, locale)} {t('projects.units')}</li>
                  <li>✓ {plan.allowExtraUsers ? `${t('billing.extraUsers')} ${formatNumber(plan.extraUserPriceEgp, locale)} ${t('billing.egpUser')}` : t('billing.noExtraUsers')}</li>
                </ul>
                <Button
                  variant={selected ? 'primary' : 'secondary'}
                  size="sm"
                  className="mt-4 w-full"
                  disabled={current}
                  onClick={() => setSelectedPlan(plan)}
                >
                  {current ? t('billing.current') : t('billing.choose')}
                </Button>
              </Card>
            );
          })}
        </div>
      )}

      {/* ---------------------------- checkout modal --------------------------- */}
      <Modal
        open={selectedPlan !== null}
        onClose={() => { setSelectedPlan(null); setPreview(null); setReceiptFile(null); setReference(''); }}
        title={t('billing.checkout')}
        footer={
          <>
            <Button variant="secondary" onClick={() => { setSelectedPlan(null); setPreview(null); }}>
              {t('common.cancel')}
            </Button>
            <Button onClick={() => void createPayment()} loading={paying} disabled={instapay.data ? !instapay.data.configured : true}>
              {t('billing.createPayment')}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <div className="flex gap-1.5">
            {([1, 6, 12] as const).map((m) => (
              <button
                key={m}
                onClick={() => setMonths(m)}
                className={`h-9 flex-1 rounded-lg text-xs font-medium transition-colors ${
                  months === m ? 'bg-primary text-white' : 'border border-line bg-card text-muted hover:text-ink'
                }`}
              >
                {m} {t('billing.monthsUnit')}
                {m === 6 && ' −16%'}
                {m === 12 && ' −20%'}
              </button>
            ))}
          </div>

          {preview && (
            <div className="rounded-xl border border-line bg-base p-4 text-sm">
              <div className="flex justify-between text-muted">
                <span>{t('billing.planFee')} × {preview.months}</span>
                <span className="tabular-nums text-ink">{egp(preview.planMonthlyEgp * preview.months, locale)}</span>
              </div>
              {preview.extraUserFeeMonthlyEgp > 0 && (
                <div className="mt-1 flex justify-between text-muted">
                  <span>{t('billing.extraUsersFee')} ({preview.extraUsers})</span>
                  <span className="tabular-nums text-ink">{egp(preview.extraUserFeeMonthlyEgp * preview.months, locale)}</span>
                </div>
              )}
              {preview.appliedDiscountPct > 0 && (
                <div className="mt-1 flex justify-between text-success">
                  <span>
                    {t('billing.discount')} ({Math.round(preview.appliedDiscountPct * 100)}%)
                    {preview.firstTimeDiscountApplied ? ` · ${t('billing.firstTime')}` : ''}
                  </span>
                  <span className="tabular-nums">−{egp(preview.discountEgp, locale)}</span>
                </div>
              )}
              <div className="mt-2 flex justify-between border-t border-line pt-2 font-bold text-ink">
                <span>{t('billing.total')}</span>
                <span className="tabular-nums">{egp(preview.totalEgp, locale)}</span>
              </div>
              <p className="mt-2 text-[11px] text-muted">{t('billing.noStackNote')}</p>
            </div>
          )}

          {/* InstaPay instructions */}
          <div className="rounded-xl border border-line p-4">
            <h3 className="text-xs font-bold text-ink">{t('billing.instapayTitle')}</h3>
            {instapay.data?.configured ? (
              <>
                <ul className="mt-2 flex flex-col gap-1 text-xs text-muted">
                  {instapay.data.steps.map((s, i) => <li key={i}>{i + 1}. {s}</li>)}
                </ul>
                <p className="mt-2 rounded-lg bg-base p-2 text-xs text-ink" dir="ltr">
                  {instapay.data.accountName} · {instapay.data.accountNumber} · {instapay.data.bankName}
                </p>
              </>
            ) : (
              <p className="mt-2 rounded-lg bg-[#FFFBEB] px-3 py-2 text-[11px] text-warning">{t('billing.instapayPending')}</p>
            )}
          </div>

          <Field label={t('billing.reference')}>
            <Input dir="ltr" value={reference} onChange={(e) => setReference(e.target.value)} placeholder="IP-XXXXX" />
          </Field>

          <div>
            <p className="mb-1.5 text-xs font-medium text-muted">{t('billing.receipt')}</p>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,application/pdf"
              onChange={(e) => setReceiptFile(e.target.files?.[0] ?? null)}
              className="w-full rounded-lg border border-line bg-card px-3 py-2 text-xs"
            />
          </div>
        </div>
      </Modal>

      {/* ------------------------------ payments ------------------------------ */}
      <Card title={t('billing.history')}>
        {(payments.data?.items ?? []).length === 0 ? (
          <p className="py-8 text-center text-xs text-muted">{t('billing.noPayments')}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-line/60">
            {(payments.data?.items ?? []).map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-ink">
                    {locale === 'ar' ? p.planNameAr : p.planNameEn} · {p.durationMonths} {t('billing.monthsUnit')}
                  </p>
                  <p className="text-xs text-muted tabular-nums">
                    {egp(p.amountEgp, locale)} · {formatDate(p.createdAt, locale)}
                    {p.referenceNumber ? ` · ${t('billing.ref')} ${p.referenceNumber}` : ''}
                  </p>
                  {p.status === 'REJECTED' && p.rejectionReason && (
                    <p className="mt-1 text-xs text-danger">{t('billing.rejectReason')}: {p.rejectionReason}</p>
                  )}
                </div>
                <StatusBadge label={t(`billing.pst.${p.status}`)} palette={PAYMENT_STATUS_COLORS[p.status]} />
                {p.status === 'PENDING' && (
                  <div className="flex gap-1.5">
                    <label className="cursor-pointer rounded-lg border border-line px-2.5 py-1 text-xs text-muted hover:bg-base">
                      {t('billing.uploadReceipt')}
                      <input
                        type="file"
                        className="hidden"
                        accept="image/jpeg,image/png,image/webp,application/pdf"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void uploadReceipt(p.id, f);
                          e.target.value = '';
                        }}
                      />
                    </label>
                    <Button variant="ghost" size="sm" onClick={() => void cancelPayment(p.id)}>{t('common.cancel')}</Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
