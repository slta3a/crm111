import type { Dictionary, Locale } from '@/lib/i18n';
import ContactForm from './ContactForm';

export default function ContactSection({ dict, locale }: { dict: Dictionary; locale: Locale }) {
  const aside = [dict.ctAside1, dict.ctAside2, dict.ctAside3];

  return (
    <section id="contact" className="py-16 sm:py-20">
      <div className="container-page grid gap-10 lg:grid-cols-[2fr_3fr]">
        <div>
          <h2 className="text-2xl font-semibold sm:text-3xl">{dict.ctTitle}</h2>
          <p className="mt-3 text-base leading-7 text-textSecondary">{dict.ctSub}</p>

          <h3 className="mt-8 font-semibold">{dict.ctAsideT}</h3>
          <ul className="mt-4 space-y-3">
            {aside.map((item) => (
              <li key={item} className="flex items-start gap-2.5 text-sm leading-6 text-textSecondary">
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="mt-1 h-3.5 w-3.5 shrink-0 text-primary"
                  aria-hidden="true"
                >
                  <polyline points="20 6 9 17 4 12" />
                </svg>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        <ContactForm dict={dict} locale={locale} />
      </div>
    </section>
  );
}
