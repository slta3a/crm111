import type { ReactNode } from 'react';
import type { Dictionary } from '@/lib/i18n';

function MockFrame({ dict, children }: { dict: Dictionary; children: ReactNode }) {
  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card">
      <div className="flex items-center gap-1.5 border-b border-border bg-bg px-4 py-2.5">
        <span className="h-2.5 w-2.5 rounded-full bg-border" aria-hidden="true" />
        <span className="h-2.5 w-2.5 rounded-full bg-border" aria-hidden="true" />
        <span className="h-2.5 w-2.5 rounded-full bg-border" aria-hidden="true" />
        <span className="mx-3 flex-1 truncate rounded-md border border-border bg-card px-3 py-1 text-[11px] text-textSecondary">
          app.insentcrm.com
        </span>
        <span className="rounded-full bg-primarySoft px-2.5 py-0.5 text-[11px] font-medium text-primary">
          {dict.shPreview}
        </span>
      </div>
      <div className="p-4">{children}</div>
    </div>
  );
}

function DashboardMock({ dict }: { dict: Dictionary }) {
  const kpis = [
    { label: dict.mockKpiNewLeads, value: '128' },
    { label: dict.mockKpiFollowups, value: '23' },
    { label: dict.mockKpiVisits, value: '9' },
  ];
  const bars = [45, 82, 58, 30];

  return (
    <div>
      <div className="grid grid-cols-3 gap-2">
        {kpis.map((kpi) => (
          <div key={kpi.label} className="rounded-lg border border-border bg-bg p-2.5">
            <p className="truncate text-[11px] text-textSecondary">{kpi.label}</p>
            <p className="mt-1 text-lg font-bold tabular-nums">{kpi.value}</p>
          </div>
        ))}
      </div>
      <div className="mt-2 grid grid-cols-5 gap-2">
        <div className="col-span-3 rounded-lg border border-border p-2.5">
          <p className="text-[11px] font-medium text-textSecondary">{dict.mockSourcesTitle}</p>
          <div className="mt-2 flex h-16 items-end gap-1.5">
            {bars.map((height, index) => (
              <div key={index} className="flex h-full flex-1 items-end">
                <div
                  className={`w-full rounded-t ${index === 1 ? 'bg-primary' : 'bg-primary/30'}`}
                  style={{ height: `${height}%` }}
                />
              </div>
            ))}
          </div>
        </div>
        <div className="col-span-2 flex flex-col items-center justify-center rounded-lg border border-border bg-bg p-2.5">
          <div
            className="relative h-16 w-16"
            style={{
              background: 'conic-gradient(#0F766E 0 45%, #1D4ED8 45% 72%, #E2E8F0 72% 100%)',
            }}
          >
            <div className="absolute inset-[24%] rounded-full bg-card" />
          </div>
          <div className="mt-2 flex items-center gap-3 text-[11px] text-textSecondary">
            <span className="flex items-center gap-1">
              <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-hidden="true" />
              {dict.mockStage3}
            </span>
            <span className="flex items-center gap-1">
              <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
              {dict.mockStage6}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

function KanbanMock({ dict }: { dict: Dictionary }) {
  const columns = [
    {
      title: dict.mockColNew,
      dot: '#1D4ED8',
      count: 2,
      cards: [
        {
          name: dict.mockLead1Name,
          phone: dict.mockLead1Phone,
          source: dict.mockLead1Source,
          sourceBg: '#EFF6FF',
          sourceText: '#1D4ED8',
          priority: true,
        },
        {
          name: dict.mockLead3Name,
          phone: dict.mockLead3Phone,
          source: dict.mockLead3Source,
          sourceBg: '#F0FDFA',
          sourceText: '#0F766E',
          priority: false,
        },
      ],
    },
    {
      title: dict.mockColContacted,
      dot: '#0F766E',
      count: 1,
      cards: [
        {
          name: dict.mockLead2Name,
          phone: dict.mockLead2Phone,
          source: dict.mockLead2Source,
          sourceBg: '#FFFBEB',
          sourceText: '#B45309',
          priority: false,
        },
      ],
    },
    {
      title: dict.mockColVisit,
      dot: '#4338CA',
      count: 0,
      cards: [],
    },
  ];

  return (
    <div>
      <p className="text-[11px] font-medium text-textSecondary">{dict.mockKanbanTitle}</p>
      <div className="mt-2 grid grid-cols-3 gap-2">
        {columns.map((column) => (
          <div key={column.title} className="rounded-lg bg-bg p-2">
            <div className="flex items-center gap-1.5 px-1 pb-2">
              <span
                className="h-2 w-2 shrink-0 rounded-full"
                style={{ backgroundColor: column.dot }}
                aria-hidden="true"
              />
              <p className="truncate text-xs font-semibold">{column.title}</p>
              <span className="ms-auto rounded-full bg-card px-1.5 py-0.5 text-[11px] text-textSecondary">
                {column.count}
              </span>
            </div>
            <div className="space-y-2">
              {column.cards.map((card) => (
                <div key={card.name} className="rounded-lg border border-border bg-card p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold">{card.name}</p>
                    {card.priority && (
                      <span
                        title={dict.mockPriorityHigh}
                        className="h-2 w-2 shrink-0 rounded-full bg-[#B91C1C]"
                        aria-hidden="true"
                      />
                    )}
                  </div>
                  <p dir="ltr" className="mt-1 text-start text-[11px] tabular-nums text-textSecondary">
                    {card.phone}
                  </p>
                  <span
                    className="mt-2 inline-block rounded-full px-2 py-0.5 text-[11px] font-medium"
                    style={{ backgroundColor: card.sourceBg, color: card.sourceText }}
                  >
                    {card.source}
                  </span>
                </div>
              ))}
              {column.count === 0 && (
                <div className="rounded-lg border border-dashed border-border px-2 py-4 text-center text-[11px] text-textSecondary">
                  {dict.mockEmpty}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function PipelineMock({ dict }: { dict: Dictionary }) {
  const stages = [
    dict.mockStage1,
    dict.mockStage2,
    dict.mockStage3,
    dict.mockStage4,
    dict.mockStage5,
    dict.mockStage6,
  ];
  const deals = [
    { name: dict.mockDeal1, value: dict.mockDeal1Value, stage: dict.mockStage2, progress: 30 },
    { name: dict.mockDeal2, value: dict.mockDeal2Value, stage: dict.mockStage4, progress: 65 },
    { name: dict.mockDeal3, value: dict.mockDeal3Value, stage: dict.mockStage5, progress: 85 },
  ];

  return (
    <div>
      <p className="text-[11px] font-medium text-textSecondary">{dict.mockPipelineTitle}</p>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        {stages.map((stage, index) => (
          <span
            key={stage}
            className={`rounded-full px-2.5 py-1 text-[11px] font-medium ${
              index === 3 ? 'bg-primarySoft text-primary' : 'border border-border text-textSecondary'
            }`}
          >
            {stage}
          </span>
        ))}
      </div>
      <div className="mt-3 space-y-2">
        {deals.map((deal) => (
          <div key={deal.name} className="rounded-lg border border-border bg-bg px-3 py-2.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold">{deal.name}</p>
                <p className="mt-0.5 text-[11px] text-textSecondary">{deal.stage}</p>
              </div>
              <p className="text-sm font-bold tabular-nums">
                {deal.value}{' '}
                <span className="text-[11px] font-medium text-textSecondary">{dict.mockEgp}</span>
              </p>
            </div>
            <div className="mt-2 h-1.5 w-full rounded-full bg-border">
              <div className="h-full rounded-full bg-primary" style={{ width: `${deal.progress}%` }} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function Screenshots({ dict }: { dict: Dictionary }) {
  const frames = [
    { mock: <DashboardMock dict={dict} />, title: dict.sh1T, caption: dict.sh1C },
    { mock: <KanbanMock dict={dict} />, title: dict.sh2T, caption: dict.sh2C },
    { mock: <PipelineMock dict={dict} />, title: dict.sh3T, caption: dict.sh3C },
  ];

  return (
    <section className="border-t border-border bg-card py-16 sm:py-20">
      <div className="container-page">
        <div className="max-w-2xl">
          <h2 className="text-2xl font-semibold sm:text-3xl">{dict.shTitle}</h2>
          <p className="mt-3 text-base leading-7 text-textSecondary">{dict.shSub}</p>
        </div>

        <div className="mt-10 grid gap-6 lg:grid-cols-3">
          {frames.map((frame) => (
            <figure key={frame.title} className="flex flex-col">
              <MockFrame dict={dict}>{frame.mock}</MockFrame>
              <figcaption className="mt-4">
                <h3 className="font-semibold">{frame.title}</h3>
                <p className="mt-1 text-sm leading-6 text-textSecondary">{frame.caption}</p>
              </figcaption>
            </figure>
          ))}
        </div>
      </div>
    </section>
  );
}
