'use client';

import { useState } from 'react';
import type { Dictionary } from '@/lib/i18n';

export default function FAQ({ dict }: { dict: Dictionary }) {
  const [open, setOpen] = useState<number | null>(0);

  const items = [
    { q: dict.faq1Q, a: dict.faq1A },
    { q: dict.faq2Q, a: dict.faq2A },
    { q: dict.faq3Q, a: dict.faq3A },
    { q: dict.faq4Q, a: dict.faq4A },
    { q: dict.faq5Q, a: dict.faq5A },
    { q: dict.faq6Q, a: dict.faq6A },
    { q: dict.faq7Q, a: dict.faq7A },
    { q: dict.faq8Q, a: dict.faq8A },
    { q: dict.faq9Q, a: dict.faq9A },
  ];

  return (
    <section id="faq" className="border-t border-border bg-card py-16 sm:py-20">
      <div className="container-page">
        <div className="max-w-2xl">
          <h2 className="text-2xl font-semibold sm:text-3xl">{dict.faqTitle}</h2>
          <p className="mt-3 text-base leading-7 text-textSecondary">{dict.faqSub}</p>
        </div>

        <div className="mt-10 grid items-start gap-3 lg:grid-cols-2">
          {items.map((item, index) => {
            const isOpen = open === index;
            return (
              <div key={item.q} className="rounded-xl border border-border bg-card">
                <button
                  type="button"
                  onClick={() => setOpen(isOpen ? null : index)}
                  aria-expanded={isOpen}
                  className="flex w-full items-center justify-between gap-4 rounded-xl px-5 py-4 text-start focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
                >
                  <span className="text-sm font-semibold sm:text-base">{item.q}</span>
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className={`h-5 w-5 shrink-0 text-textSecondary transition-transform duration-150 ${
                      isOpen ? 'rotate-180' : ''
                    }`}
                    aria-hidden="true"
                  >
                    <polyline points="6 9 12 15 18 9" />
                  </svg>
                </button>
                <div
                  className={`grid transition-all duration-200 ease-out ${
                    isOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                  }`}
                >
                  <div className="overflow-hidden">
                    <p className="px-5 pb-5 text-sm leading-7 text-textSecondary">{item.a}</p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
