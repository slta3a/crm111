import type { Dictionary } from '@/lib/i18n';

type FeatureIconName =
  | 'leads'
  | 'pipeline'
  | 'tasks'
  | 'building'
  | 'campaign'
  | 'automation'
  | 'reports'
  | 'roles'
  | 'ai';

function FeatureIcon({ name }: { name: FeatureIconName }) {
  return (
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
      {name === 'leads' && (
        <>
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
          <path d="M16 3.13a4 4 0 0 1 0 7.75" />
        </>
      )}
      {name === 'pipeline' && (
        <>
          <polyline points="22 7 13.5 15.5 8.5 10.5 2 17" />
          <polyline points="16 7 22 7 22 13" />
        </>
      )}
      {name === 'tasks' && (
        <>
          <polyline points="9 11 12 14 22 4" />
          <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
        </>
      )}
      {name === 'building' && (
        <>
          <path d="M3 21h18" />
          <path d="M5 21V7l7-4 7 4v14" />
          <path d="M10 21v-4h4v4" />
          <path d="M9 9h.01" />
          <path d="M15 9h.01" />
          <path d="M9 13h.01" />
          <path d="M15 13h.01" />
        </>
      )}
      {name === 'campaign' && (
        <>
          <path d="M3 11l18-5v12L3 14v-3z" />
          <path d="M11.6 16.8a3 3 0 1 1-5.8-1.6" />
        </>
      )}
      {name === 'automation' && <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />}
      {name === 'reports' && (
        <>
          <line x1="12" y1="20" x2="12" y2="10" />
          <line x1="18" y1="20" x2="18" y2="4" />
          <line x1="6" y1="20" x2="6" y2="16" />
        </>
      )}
      {name === 'roles' && <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />}
      {name === 'ai' && (
        <>
          <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
          <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
          <line x1="12" y1="19" x2="12" y2="23" />
        </>
      )}
    </svg>
  );
}

export default function Features({ dict }: { dict: Dictionary }) {
  const items = [
    { icon: 'leads' as const, title: dict.fe1T, desc: dict.fe1D, badge: null },
    { icon: 'pipeline' as const, title: dict.fe2T, desc: dict.fe2D, badge: null },
    { icon: 'tasks' as const, title: dict.fe3T, desc: dict.fe3D, badge: null },
    { icon: 'building' as const, title: dict.fe4T, desc: dict.fe4D, badge: null },
    { icon: 'campaign' as const, title: dict.fe5T, desc: dict.fe5D, badge: null },
    { icon: 'automation' as const, title: dict.fe6T, desc: dict.fe6D, badge: null },
    { icon: 'reports' as const, title: dict.fe7T, desc: dict.fe7D, badge: null },
    { icon: 'roles' as const, title: dict.fe8T, desc: dict.fe8D, badge: null },
    { icon: 'ai' as const, title: dict.fe9T, desc: dict.fe9D, badge: dict.feAiBadge },
  ];

  return (
    <section id="features" className="py-16 sm:py-20">
      <div className="container-page">
        <div className="max-w-2xl">
          <h2 className="text-2xl font-semibold sm:text-3xl">{dict.feTitle}</h2>
          <p className="mt-3 text-base leading-7 text-textSecondary">{dict.feSub}</p>
        </div>

        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => (
            <article
              key={item.title}
              className="relative rounded-xl border border-border bg-card p-5 transition-colors duration-150 hover:border-primary"
            >
              {item.badge && (
                <span className="absolute end-4 top-4 rounded-full bg-[#FFFBEB] px-2.5 py-0.5 text-xs font-medium text-[#B45309]">
                  {item.badge}
                </span>
              )}
              <span className="grid h-10 w-10 place-items-center rounded-lg bg-primarySoft text-primary">
                <FeatureIcon name={item.icon} />
              </span>
              <h3 className="mt-4 font-semibold">{item.title}</h3>
              <p className="mt-2 text-sm leading-6 text-textSecondary">{item.desc}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
