'use client';

/**
 * Lightweight inline charts (SVG/CSS, zero dependencies — design system §5).
 * Numbers render with Latin digits; bars/funnels use CSS so RTL stays safe.
 */

const PRIMARY = '#0F766E';

/* ------------------------------- Bar chart (CSS) ------------------------------ */

export function BarChart({ data, suffix = '' }: { data: Array<{ label: string; value: number; color?: string }>; suffix?: string }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  if (data.length === 0) return <p className="py-6 text-center text-xs text-muted">—</p>;
  return (
    <div className="flex flex-col gap-2.5">
      {data.map((d) => (
        <div key={d.label} className="flex items-center gap-3">
          <span className="w-28 shrink-0 truncate text-xs text-muted" title={d.label}>
            {d.label}
          </span>
          <div className="h-6 flex-1 overflow-hidden rounded-md bg-base" style={{ direction: 'ltr' }}>
            <div
              className="h-full rounded-md transition-[width] duration-300"
              style={{ width: `${Math.max(2, (d.value / max) * 100)}%`, backgroundColor: d.color ?? PRIMARY }}
            />
          </div>
          <span className="w-14 shrink-0 text-end text-xs font-medium text-ink tabular-nums">
            {d.value}
            {suffix}
          </span>
        </div>
      ))}
    </div>
  );
}

/* ------------------------------ Line chart (SVG) ------------------------------ */

export function LineChart({ data }: { data: Array<{ date: string; value: number }> }) {
  if (data.length === 0) return <p className="py-6 text-center text-xs text-muted">—</p>;
  const W = 640;
  const H = 180;
  const PAD = 12;
  const max = Math.max(1, ...data.map((d) => d.value));
  const stepX = data.length > 1 ? (W - PAD * 2) / (data.length - 1) : 0;
  const points = data.map((d, i) => ({
    x: PAD + i * stepX,
    y: H - PAD - (d.value / max) * (H - PAD * 2),
  }));
  const line = points.map((p) => `${p.x},${p.y}`).join(' ');
  const area = `${PAD},${H - PAD} ${line} ${W - PAD},${H - PAD}`;

  return (
    <div style={{ direction: 'ltr' }}>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-44 w-full" role="img" aria-label="line chart">
        <polygon points={area} fill={PRIMARY} opacity="0.12" />
        <polyline points={line} fill="none" stroke={PRIMARY} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
        {points.map((p, i) => (
          <circle key={i} cx={p.x} cy={p.y} r="3" fill="#fff" stroke={PRIMARY} strokeWidth="2">
            <title>{`${data[i].date}: ${data[i].value}`}</title>
          </circle>
        ))}
      </svg>
      <div className="flex justify-between px-1 text-[10px] text-muted">
        <span>{data[0]?.date}</span>
        <span>{data[data.length - 1]?.date}</span>
      </div>
    </div>
  );
}

/* ------------------------------ Donut chart (SVG) ----------------------------- */

const DONUT_COLORS = ['#0F766E', '#1D4ED8', '#B45309', '#047857', '#B91C1C', '#4338CA', '#64748B'];

export function DonutChart({ data }: { data: Array<{ label: string; value: number }> }) {
  const total = data.reduce((s, d) => s + d.value, 0);
  if (total === 0) return <p className="py-6 text-center text-xs text-muted">—</p>;
  const R = 54;
  const C = 2 * Math.PI * R;
  let offset = 0;

  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-center">
      <svg viewBox="0 0 140 140" className="h-36 w-36 shrink-0" role="img" aria-label="donut chart" style={{ direction: 'ltr' }}>
        {data.map((d, i) => {
          const frac = d.value / total;
          const dash = `${frac * C} ${C}`;
          const el = (
            <circle
              key={d.label}
              cx="70"
              cy="70"
              r={R}
              fill="none"
              stroke={DONUT_COLORS[i % DONUT_COLORS.length]}
              strokeWidth="16"
              strokeDasharray={dash}
              strokeDashoffset={-offset}
              transform="rotate(-90 70 70)"
            >
              <title>{`${d.label}: ${d.value}`}</title>
            </circle>
          );
          offset += frac * C;
          return el;
        })}
        <text x="70" y="76" textAnchor="middle" fontSize="18" fontWeight="700" fill="#0F172A">
          {total}
        </text>
      </svg>
      <ul className="flex w-full flex-col gap-1.5">
        {data.map((d, i) => (
          <li key={d.label} className="flex items-center justify-between gap-2 text-xs">
            <span className="flex items-center gap-2 text-muted">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: DONUT_COLORS[i % DONUT_COLORS.length] }} />
              <span className="truncate">{d.label}</span>
            </span>
            <span className="font-medium text-ink tabular-nums">{d.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ------------------------------- Funnel (CSS) -------------------------------- */

export function FunnelChart({ data }: { data: Array<{ label: string; count: number }> }) {
  const max = Math.max(1, ...data.map((d) => d.count));
  if (data.length === 0) return <p className="py-6 text-center text-xs text-muted">—</p>;
  return (
    <div className="flex flex-col gap-1.5">
      {data.map((d, i) => (
        <div key={d.label} className="flex items-center gap-3">
          <span className="w-24 shrink-0 text-xs text-muted">{d.label}</span>
          <div className="h-8 flex-1" style={{ direction: 'ltr' }}>
            <div
              className="flex h-full items-center justify-end rounded-md pr-2 text-[11px] font-medium text-white tabular-nums"
              style={{
                width: `${Math.max(6, (d.count / max) * 100)}%`,
                backgroundColor: PRIMARY,
                opacity: 1 - i * 0.11,
              }}
            >
              {d.count}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

/* ------------------------------ Progress (CSS) -------------------------------- */

export function ProgressBar({ value, target }: { value: number; target: number }) {
  const pct = target > 0 ? Math.min(100, Math.round((value / target) * 100)) : 0;
  return (
    <div>
      <div className="mb-1 flex items-center justify-between text-xs">
        <span className="text-muted tabular-nums">
          {value} / {target}
        </span>
        <span className="font-medium text-ink tabular-nums">{pct}%</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-base" style={{ direction: 'ltr' }}>
        <div
          className={`h-full rounded-full transition-[width] duration-300 ${pct >= 100 ? 'bg-success' : 'bg-primary'}`}
          style={{ width: `${Math.max(2, pct)}%` }}
        />
      </div>
    </div>
  );
}
