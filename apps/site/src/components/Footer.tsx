import Link from 'next/link';
import type { Dictionary, Locale } from '@/lib/i18n';
import { loginUrl, registerUrl } from '@/lib/urls';
import Logo from './Logo';

export default function Footer({ dict, locale }: { dict: Dictionary; locale: Locale }) {
  const year = new Date().getFullYear();
  const quickLinks = [
    { href: '#features', label: dict.navFeatures },
    { href: '#how', label: dict.navHow },
    { href: '#pricing', label: dict.navPricing },
    { href: '#faq', label: dict.navFaq },
    { href: '#contact', label: dict.navContact },
  ];

  return (
    <footer className="border-t border-border bg-card">
      <div className="container-page grid gap-10 py-12 md:grid-cols-[2fr_1fr_1fr]">
        <div>
          <Logo />
          <p className="mt-4 max-w-sm text-sm leading-6 text-textSecondary">{dict.ftTagline}</p>
        </div>

        <div>
          <h3 className="text-sm font-semibold">{dict.ftLinksT}</h3>
          <ul className="mt-4 space-y-2.5">
            {quickLinks.map((link) => (
              <li key={link.href}>
                <a
                  href={link.href}
                  className="text-sm text-textSecondary transition-colors duration-150 hover:text-primary"
                >
                  {link.label}
                </a>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <h3 className="text-sm font-semibold">{dict.ftStartT}</h3>
          <ul className="mt-4 space-y-2.5">
            <li>
              <a
                href={registerUrl(locale)}
                className="text-sm font-medium text-primary transition-colors duration-150 hover:text-primary/80"
              >
                {dict.heroCtaPrimary}
              </a>
            </li>
            <li>
              <a
                href={loginUrl(locale)}
                className="text-sm text-textSecondary transition-colors duration-150 hover:text-primary"
              >
                {dict.navLogin}
              </a>
            </li>
          </ul>
        </div>
      </div>

      <div className="border-t border-border">
        <div className="container-page flex flex-wrap items-center justify-between gap-2 py-5 text-xs text-textSecondary">
          <p>
            © {year} Insent CRM — {dict.ftRights}
          </p>
          <p>{dict.ftMade}</p>
        </div>
      </div>
    </footer>
  );
}
