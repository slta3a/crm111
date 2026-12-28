import Link from 'next/link';
import type { Dictionary, Locale } from '@/lib/i18n';
import { loginUrl, registerUrl } from '@/lib/urls';

export default function Hero({ dict, locale }: { dict: Dictionary; locale: Locale }) {
  const points = [dict.heroPoint1, dict.heroPoint2, dict.heroPoint3];
  const kpis = [
    { label: dict.mockKpiNewLeads, value: '128' },
    { label: dict.mockKpiFollowups, value: '23' },
    { label: dict.mockKpiVisits, value: '9' },
    { label: dict.mockKpiContracts, value: '4' },
  ];
  const bars = [45, 82, 60, 34];

  return (
    <section className="relative overflow-hidden pt-16">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute -top-32 end-[-8%] h-[420px] w-[420px] rounded-[48px] bg-primarySoft" />
        <div className="absolute start-[-10%] top-72 h-64 w-64 rounded-[40px] bg-primarySoft" />
      </div>

      <div className="container-page grid items-center gap-12 py-16 sm:py-20 lg:grid-cols-[1.05fr_1fr] lg:py-24">
        <div>
          <span className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1 text-xs font-medium text-primary">
            <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-hidden="true" />
            {dict.heroBadge}
          </span>

          <h1 className="mt-5 text-balance text-4xl font-semibold leading-[1.25] tracking-tight sm:text-5xl sm:leading-[1.2]">
            {dict.heroTitle}
          </h1>

          <p className="mt-5 max-w-xl text-base leading-7 text-textSecondary sm:text-lg sm:leading-8">
            {dict.heroSub}
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link
              href={registerUrl(locale)}
              className="inline-flex h-12 items-center rounded-lg bg-primary px-6 text-sm font-semibold text-white transition-colors duration-150 hover:bg-primary/90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              {dict.heroCtaPrimary}
            </Link>
            <Link
              href={loginUrl(locale)}
              className="inline-flex h-12 items-center rounded-lg border border-border bg-card px-6 text-sm font-semibold text-textPrimary transition-colors duration-150 hover:border-primary hover:text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              {dict.heroCtaSecondary}
            </Link>
          </div>

          <p className="mt-4 text-sm text-textSecondary">{dict.heroTrialNote}</p>

          <ul className="mt-8 grid gap-3 sm:grid-cols-3">
            {points.map((point) => (
              <li key={point} className="flex items-start gap-2 text-sm leading-6 text-textSecondary">
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="mt-0.5 h-4 w-4 shrink-0 text-primary"
                  aria-hidden="true"
                >
                  <polyline points="20 6 9 17 4 12" />
                </svg>
                <span>{point}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="relative">
          <span className="absolute -top-3 end-4 z-10 rounded-full border border-border bg-card px-3 py-1 text-xs font-medium text-textSecondary">
            {dict.shPreview}
          </span>
          <div className="rounded-xl border border-border bg-card p-4 sm:p-5">
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold">{dict.mockDashTitle}</p>
              <span className="rounded-full bg-primarySoft px-2.5 py-0.5 text-xs font-medium text-primary">
                Insent CRM
              </span>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
              {kpis.map((kpi) => (
                <div key={kpi.label} className="rounded-lg border border-border bg-bg p-3">
                  <p className="text-[11px] text-textSecondary">{kpi.label}</p>
                  <p className="mt-1 text-xl font-bold tabular-nums">{kpi.value}</p>
                </div>
              ))}
            </div>

            <div className="mt-3 rounded-lg border border-border p-3">
              <p className="text-xs font-medium text-textSecondary">{dict.mockSourcesTitle}</p>
              <div className="mt-3 flex h-20 items-end gap-2 sm:gap-3">
                {bars.map((height, index) => (
                  <div key={index} className="flex h-full flex-1 items-end">
                    <div
                      className={`w-full rounded-t-md ${index === 1 ? 'bg-primary' : 'bg-primary/30'}`}
                      style={{ height: `${height}%` }}
                    />
                  </div>
                ))}
              </div>
              <div className="mt-2 grid grid-cols-4 gap-2 sm:gap-3">
                {[dict.mockSource1, dict.mockSource2, dict.mockSource3, dict.mockSource4].map((label) => (
                  <p key={label} className="truncate text-center text-[11px] text-textSecondary">
                    {label}
                  </p>
                ))}
              </div>
            </div>

            <div className="mt-3 space-y-2">
              <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-bg px-3 py-2">
                <span className="truncate text-xs font-medium">{dict.mockTask1}</span>
                <span className="shrink-0 rounded-full bg-[#FFFBEB] px-2.5 py-0.5 text-[11px] font-medium text-[#B45309]">
                  {dict.mockOverdue}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-bg px-3 py-2">
                <span className="truncate text-xs font-medium">{dict.mockTask2}</span>
                <span className="shrink-0 rounded-full bg-[#F0FDF4] px-2.5 py-0.5 text-[11px] font-medium text-[#047857]">
                  {dict.mockDone}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
