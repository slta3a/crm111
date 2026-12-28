import type { Dictionary } from '@/lib/i18n';

export default function ProductIntro({ dict }: { dict: Dictionary }) {
  const values = [
    { title: dict.introValue1T, desc: dict.introValue1D, icon: 'data' },
    { title: dict.introValue2T, desc: dict.introValue2D, icon: 'calendar' },
    { title: dict.introValue3T, desc: dict.introValue3D, icon: 'chart' },
  ] as const;

  return (
    <section className="py-16 sm:py-20">
      <div className="container-page">
        <div className="max-w-3xl">
          <h2 className="text-2xl font-semibold sm:text-3xl">{dict.introTitle}</h2>
          <p className="mt-4 text-base leading-7 text-textSecondary sm:leading-8">{dict.introP1}</p>
          <p className="mt-4 text-base leading-7 text-textSecondary sm:leading-8">{dict.introP2}</p>
        </div>

        <div className="mt-10 grid gap-4 sm:grid-cols-3">
          {values.map((value) => (
            <div key={value.title} className="rounded-xl border border-border bg-card p-5">
              <span className="grid h-10 w-10 place-items-center rounded-lg bg-primarySoft text-primary">
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="h-5 w-5"
                  aria-hidden="true"
                >
                  {value.icon === 'data' && (
                    <>
                      <ellipse cx="12" cy="5" rx="9" ry="3" />
                      <path d="M3 5v14a9 3 0 0 0 18 0V5" />
                      <path d="M3 12a9 3 0 0 0 18 0" />
                    </>
                  )}
                  {value.icon === 'calendar' && (
                    <>
                      <rect x="3" y="4" width="18" height="18" rx="2" />
                      <line x1="16" y1="2" x2="16" y2="6" />
                      <line x1="8" y1="2" x2="8" y2="6" />
                      <line x1="3" y1="10" x2="21" y2="10" />
                    </>
                  )}
                  {value.icon === 'chart' && (
                    <>
                      <line x1="12" y1="20" x2="12" y2="10" />
                      <line x1="18" y1="20" x2="18" y2="4" />
                      <line x1="6" y1="20" x2="6" y2="16" />
                    </>
                  )}
                </svg>
              </span>
              <h3 className="mt-4 font-semibold">{value.title}</h3>
              <p className="mt-2 text-sm leading-6 text-textSecondary">{value.desc}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
