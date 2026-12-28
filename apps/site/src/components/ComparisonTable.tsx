import type { Dictionary } from '@/lib/i18n';

type Row = { label: string; all: string | true; plan: string };

export default function ComparisonTable({ dict }: { dict: Dictionary }) {
  const rows: Row[] = [
    { label: dict.cmp1, all: true, plan: dict.cmpNa },
    { label: dict.cmp2, all: true, plan: dict.cmpNa },
    { label: dict.cmp3, all: true, plan: dict.cmpNa },
    { label: dict.cmp4, all: true, plan: dict.cmpNa },
    { label: dict.cmp5, all: true, plan: dict.cmpNa },
    { label: dict.cmp6, all: true, plan: dict.cmpUnitsVal },
    { label: dict.cmp7, all: dict.cmpNa, plan: dict.cmpUsersVal },
    { label: dict.cmp8, all: dict.cmpYes, plan: dict.cmpImportVal },
    { label: dict.cmp9, all: dict.cmpNa, plan: dict.cmpAiVal },
  ];

  return (
    <section className="py-16 sm:py-20">
      <div className="container-page">
        <div className="max-w-2xl">
          <h2 className="text-2xl font-semibold sm:text-3xl">{dict.cmpTitle}</h2>
          <p className="mt-3 text-base leading-7 text-textSecondary">{dict.cmpSub}</p>
        </div>

        <div className="mt-10 overflow-x-auto rounded-xl border border-border bg-card">
          <table className="w-full min-w-[560px] text-sm">
            <thead>
              <tr className="border-b border-border bg-bg">
                <th scope="col" className="px-5 py-3.5 text-start font-semibold">
                  {dict.cmpHeadFeature}
                </th>
                <th scope="col" className="px-5 py-3.5 text-start font-semibold">
                  {dict.cmpHeadAll}
                </th>
                <th scope="col" className="px-5 py-3.5 text-start font-semibold">
                  {dict.cmpHeadPlan}
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.label} className="border-b border-border last:border-b-0">
                  <th scope="row" className="px-5 py-3.5 text-start font-medium">
                    {row.label}
                  </th>
                  <td className="px-5 py-3.5">
                    {row.all === true ? (
                      <span className="inline-flex items-center gap-1.5 font-medium text-success">
                        <svg
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          className="h-3.5 w-3.5"
                          aria-hidden="true"
                        >
                          <polyline points="20 6 9 17 4 12" />
                        </svg>
                        {dict.cmpYes}
                      </span>
                    ) : (
                      <span className="text-textSecondary">{row.all}</span>
                    )}
                  </td>
                  <td className="px-5 py-3.5 text-textSecondary">{row.plan}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
