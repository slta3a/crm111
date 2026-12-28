'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import type { Dictionary, Locale } from '@/lib/i18n';
import { loginUrl, registerUrl } from '@/lib/urls';
import Logo from './Logo';

export default function Navbar({ dict, locale }: { dict: Dictionary; locale: Locale }) {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const otherLocale: Locale = locale === 'ar' ? 'en' : 'ar';

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const links = [
    { href: '#features', label: dict.navFeatures },
    { href: '#how', label: dict.navHow },
    { href: '#pricing', label: dict.navPricing },
    { href: '#faq', label: dict.navFaq },
    { href: '#contact', label: dict.navContact },
  ];

  return (
    <header
      className={`fixed inset-x-0 top-0 z-40 transition-colors duration-150 ${
        open || scrolled ? 'border-b border-border bg-card/80 backdrop-blur-md' : 'bg-transparent'
      }`}
    >
      <div className="container-page flex h-16 items-center justify-between gap-3">
        <Link href={`/${locale}`} aria-label="Insent CRM">
          <Logo />
        </Link>

        <nav className="hidden items-center gap-1 lg:flex">
          {links.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="rounded-lg px-3 py-2 text-sm font-medium text-textSecondary transition-colors duration-150 hover:bg-primarySoft hover:text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
            >
              {item.label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <Link
            href={`/${otherLocale}`}
            className="rounded-lg border border-border px-3 py-2 text-sm font-medium text-textSecondary transition-colors duration-150 hover:border-primary hover:text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
          >
            {dict.navLang}
          </Link>
          <Link
            href={loginUrl(locale)}
            className="hidden rounded-lg px-3 py-2 text-sm font-medium text-textSecondary transition-colors duration-150 hover:bg-primarySoft hover:text-primary sm:inline-flex focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
          >
            {dict.navLogin}
          </Link>
          <Link
            href={registerUrl(locale)}
            className="hidden h-10 items-center rounded-lg bg-primary px-4 text-sm font-semibold text-white transition-colors duration-150 hover:bg-primary/90 sm:inline-flex focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            {dict.navStart}
          </Link>
          <button
            type="button"
            onClick={() => setOpen((value) => !value)}
            className="grid h-10 w-10 place-items-center rounded-lg border border-border text-textSecondary transition-colors duration-150 hover:text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary lg:hidden"
            aria-expanded={open}
            aria-label={open ? dict.navClose : dict.navMenu}
          >
            {open ? (
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                className="h-5 w-5"
                aria-hidden="true"
              >
                <path d="M18 6 6 18" />
                <path d="m6 6 12 12" />
              </svg>
            ) : (
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                className="h-5 w-5"
                aria-hidden="true"
              >
                <path d="M4 6h16" />
                <path d="M4 12h16" />
                <path d="M4 18h16" />
              </svg>
            )}
          </button>
        </div>
      </div>

      {open && (
        <div className="lg:hidden">
          <div className="container-page pb-4">
            <div className="rounded-xl border border-border bg-card/90 p-3 shadow-lg backdrop-blur-md">
              <nav className="grid gap-1">
                {links.map((item) => (
                  <a
                    key={item.href}
                    href={item.href}
                    onClick={() => setOpen(false)}
                    className="rounded-lg px-3 py-2.5 text-sm font-medium text-textSecondary transition-colors duration-150 hover:bg-primarySoft hover:text-primary"
                  >
                    {item.label}
                  </a>
                ))}
              </nav>
              <div className="mt-3 grid gap-2 border-t border-border pt-3">
                <Link
                  href={loginUrl(locale)}
                  onClick={() => setOpen(false)}
                  className="inline-flex h-11 items-center justify-center rounded-lg border border-border text-sm font-semibold text-textPrimary transition-colors duration-150 hover:border-primary hover:text-primary"
                >
                  {dict.navLogin}
                </Link>
                <Link
                  href={registerUrl(locale)}
                  onClick={() => setOpen(false)}
                  className="inline-flex h-11 items-center justify-center rounded-lg bg-primary text-sm font-semibold text-white transition-colors duration-150 hover:bg-primary/90"
                >
                  {dict.navStart}
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
