'use client';

/**
 * Help center — quick-start guide, workflow walkthroughs and FAQs.
 */
import { getT, type Locale } from '@/lib/i18n';

export default function HelpPage({ params }: { params: { locale: string } }) {
  const locale: Locale = params.locale === 'en' ? 'en' : 'ar';
  const t = getT(locale);

  const sections: Array<{ title: string; items: string[] }> = [
    { title: t('help.gettingStarted'), items: [t('help.gs1'), t('help.gs2'), t('help.gs3'), t('help.gs4')] },
    { title: t('help.leadsFlow'), items: [t('help.lf1'), t('help.lf2'), t('help.lf3')] },
    { title: t('help.teamRoles'), items: [t('help.tr1'), t('help.tr2'), t('help.tr3')] },
    { title: t('help.billingFlow'), items: [t('help.bf1'), t('help.bf2'), t('help.bf3')] },
  ];

  const faqs: Array<[string, string]> = [
    [t('help.faq1q'), t('help.faq1a')],
    [t('help.faq2q'), t('help.faq2a')],
    [t('help.faq3q'), t('help.faq3a')],
    [t('help.faq4q'), t('help.faq4a')],
    [t('help.faq5q'), t('help.faq5a')],
  ];

  return (
    <div className="flex flex-col gap-4">
      <header>
        <h1 className="text-xl font-bold text-ink">{t('help.title')}</h1>
        <p className="mt-0.5 text-xs text-muted">{t('help.subtitle')}</p>
      </header>

      <div className="grid gap-4 md:grid-cols-2">
        {sections.map((s) => (
          <section key={s.title} className="rounded-xl border border-line bg-card p-5">
            <h2 className="mb-3 text-sm font-bold text-ink">{s.title}</h2>
            <ol className="flex flex-col gap-2">
              {s.items.map((item, i) => (
                <li key={i} className="flex gap-2.5 text-xs text-muted">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary-soft text-[10px] font-bold text-primary tabular-nums">
                    {i + 1}
                  </span>
                  {item}
                </li>
              ))}
            </ol>
          </section>
        ))}
      </div>

      <section className="rounded-xl border border-line bg-card p-5">
        <h2 className="mb-3 text-sm font-bold text-ink">{t('help.faqTitle')}</h2>
        <div className="flex flex-col gap-2">
          {faqs.map(([q, a], i) => (
            <details key={i} className="group rounded-lg border border-line px-4 py-3">
              <summary className="cursor-pointer list-none text-xs font-semibold text-ink marker:hidden">
                <span className="me-2 inline-block text-primary transition-transform group-open:rotate-90">›</span>
                {q}
              </summary>
              <p className="mt-2 ps-5 text-xs leading-relaxed text-muted">{a}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="rounded-xl border border-line bg-primary-soft p-5 text-center">
        <p className="text-sm font-semibold text-ink">{t('help.needMore')}</p>
        <p className="mt-1 text-xs text-muted">{t('help.supportHint')}</p>
      </section>
    </div>
  );
}
