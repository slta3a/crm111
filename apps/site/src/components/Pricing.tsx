import Link from 'next/link';
import type { Dictionary, Locale } from '@/lib/i18n';
import { registerUrl } from '@/lib/urls';

export default function Pricing({ dict, locale }: { dict: Dictionary; locale: Locale }) {
  const plans = [
    { name: dict.prName1, price: dict.prPrice1, users: dict.prUsers1, units: dict.prUnits1, popular: false },
    { name: dict.prName2, price: dict.prPrice2, users: dict.prUsers2, units: dict.prUnits2, popular: true },
    { name: dict.prName3, price: dict.prPrice3, users: dict.prUsers3, units: dict.prUnits3, popular: false },
  ];
  const common = [dict.prCommon1, dict.prCommon2, dict.prCommon3, dict.prCommon4];

  return (
    <section id="pricing" className="border-t border-border bg-card py-16 sm:py-20">
      <div className="container-page">
        <div className="max-w-2xl">
          <h2 className="text-2xl font-semibold sm:text-3xl">{dict.prTitle}</h2>
          <p className="mt-3 text-base leading-7 text-textSecondary">{dict.prSub}</p>
        </div>

        <div className="mt-10 grid gap-6 lg:grid-cols-3">
          {plans.map((plan) => (
            <article
              key={plan.name}
              className={`relative flex flex-col rounded-xl border bg-card p-6 ${
                plan.popular ? 'border-primary' : 'border-border'
              }`}
            >
              {plan.popular && (
                <span className="absolute -top-3 inset-x-0 mx-auto w-max rounded-full bg-primary px-3 py-1 text-xs font-semibold text-white">
                  {dict.prPopular}
                </span>
              )}
              <h3 className="font-semibold">{plan.name}</h3>
              <p className="mt-4 flex flex-wrap items-baseline gap-1.5">
                <span className="text-4xl font-bold tabular-nums">{plan.price}</span>
                <span className="text-sm font-medium text-textSecondary">
                  {dict.prCurrency} {dict.prPerMonth}
                </span>
              </p>

              <div className="mt-4 space-y-2 border-t border-border pt-4 text-sm">
                <p className="flex items-center gap-2 text-textSecondary">
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="h-4 w-4 shrink-0 text-primary"
                    aria-hidden="true"
                  >
                    <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                    <circle cx="9" cy="7" r="4" />
                    <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
                    <path d="M16 3.13a4 4 0 0 1 0 7.75" />
                  </svg>
                  {plan.users}
                </p>
                <p className="flex items-center gap-2 text-textSecondary">
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="h-4 w-4 shrink-0 text-primary"
                    aria-hidden="true"
                  >
                    <path d="M3 21h18" />
                    <path d="M5 21V7l7-4 7 4v14" />
                    <path d="M10 21v-4h4v4" />
                  </svg>
                  {plan.units}
                </p>
              </div>

              <ul className="mt-4 flex-1 space-y-2.5 border-t border-border pt-4">
                {common.map((item) => (
                  <li key={item} className="flex items-start gap-2 text-sm leading-6 text-textSecondary">
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="mt-1 h-3.5 w-3.5 shrink-0 text-success"
                      aria-hidden="true"
                    >
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>

              <Link
                href={registerUrl(locale)}
                className={`mt-6 inline-flex h-11 items-center justify-center rounded-lg text-sm font-semibold transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
                  plan.popular
                    ? 'bg-primary text-white hover:bg-primary/90'
                    : 'border border-border text-textPrimary hover:border-primary hover:text-primary'
                }`}
              >
                {dict.prCta}
              </Link>
            </article>
          ))}
        </div>

        <div className="mt-8 rounded-xl border border-border bg-card p-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <p className="flex items-start gap-2.5 text-sm leading-6 text-textSecondary">
              <span className="rounded-full bg-primarySoft px-2 py-0.5 text-xs font-semibold text-primary">
                −16%
              </span>
              <span>{dict.prDiscount6}</span>
            </p>
            <p className="flex items-start gap-2.5 text-sm leading-6 text-textSecondary">
              <span className="rounded-full bg-primarySoft px-2 py-0.5 text-xs font-semibold text-primary">
                −20%
              </span>
              <span>{dict.prDiscount12}</span>
            </p>
          </div>
          <div className="mt-4 space-y-2 border-t border-border pt-4">
            <p className="text-sm leading-6 text-textSecondary">{dict.prExtraUsers}</p>
            <p className="text-sm leading-6 text-textSecondary">{dict.prDiscountNote}</p>
            <p className="text-sm leading-6 text-textSecondary">{dict.prBillingNote}</p>
          </div>
        </div>
      </div>
    </section>
  );
}
