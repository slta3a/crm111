# Insent CRM — Design System (v1)

The design language for **all four** Insent applications (site, web app, owner console).
Implementation target: **Tailwind CSS 3** + React/Next 14. Arabic (RTL) is the PRIMARY
language; English (LTR) is secondary. The system is optimized for 8–10 hour daily use:
calm, minimal, no heavy gradients, no decorative shadows.

## 1. Color palette

| Token | Hex | Usage |
|---|---|---|
| `bg-base` | `#F4F7F6` | App background |
| `bg-card` | `#FFFFFF` | Cards, panels, modals |
| `border` | `#E2E8F0` | All borders, dividers |
| `primary` (teal) | `#0F766E` | Primary buttons, active nav, links |
| `primary-soft` | `#F0FDFA` | Selected states, teal tint backgrounds |
| `accent` (blue) | `#1D4ED8` | Secondary actions, info, focus accents |
| `text-primary` | `#0F172A` | Main text |
| `text-secondary` | `#475569` | Muted text, labels, captions |
| `success` | `#047857` | Success states |
| `warning` | `#B45309` | Warnings |
| `danger` | `#B91C1C` | Errors, destructive |

### Lead status palette (bg / text)

| Status | bg | text |
|---|---|---|
| New (جديد) | `#EFF6FF` | `#1D4ED8` |
| Contacted (تم التواصل) | `#F0FDFA` | `#0F766E` |
| Qualified (مؤهل) | `#F0FDF4` | `#15803D` |
| Unqualified (غير مؤهل) | `#F8FAFC` | `#64748B` |
| Follow-up (متابعة لاحقاً) | `#FFFBEB` | `#B45309` |
| Site visit (زيارة موقع) | `#EEF2FF` | `#4338CA` |
| Booking (حجز) | `#ECFDF5` | `#047857` |
| Contract (عقد) | `#ECFDF5` | `#047857` |
| Rejected (مرفوض) | `#FEF2F2` | `#B91C1C` |

Same palette serves deal stages (NEW → LOST).

## 2. Typography

- Arabic: **IBM Plex Sans Arabic** (300/400/500/600/700) via `next/font/google`
- English/Latin: **Inter**
- Scale (desktop / mobile):
  - page title: 24px / 20px — 600 weight
  - section title: 18px / 16px — 600
  - body: 14px / 14px — 400
  - caption/label: 12px — 500
  - KPI number: 28px — 700, tabular-nums
- Numbers always render with Latin digits (`ar-EG-u-nu-latn` locale for Intl).

## 3. Direction (RTL first)

- `<html dir="rtl" lang="ar">` by default; `dir="ltr" lang="en"` when locale=en.
- Use CSS logical properties only (`ms-*`, `me-*`, `ps-*`, `pe-*`, `start-*`, `end-*`) — never left/right utilities.
- Sidebar sits on the START side (right in Arabic, left in English) and collapses to icons.
- Charts render LTR (numbers), with labels positioned for the reading direction.

## 4. Layout

**Desktop ≥1024px**: sidebar (240px expanded / 64px collapsed) + topbar (64px) + content (`max-w-[1400px]`, `p-6`).
**Tablet 640–1023px**: sidebar hidden → glassmorphism dropdown menu from the topbar (`backdrop-blur-md bg-white/80`).
**Mobile <640px**: bottom navigation (5 items max, 56px, active tinted `#F0FDFA`/`#0F766E`), topbar shrinks to logo + notifications + avatar.

Content cards: `rounded-xl border bg-white` with `p-5`; NO drop shadows except modals/dropdowns (`shadow-lg`).

## 5. Components (shared `components/ui`)

- **Button** — variants: primary (teal, white text), secondary (white, border), ghost (text only), danger. Sizes sm/md/lg. Loading state with spinner. Icon support with `gap-2`.
- **Input / Select / Textarea** — label above, 12px secondary; focus ring `primary` 2px; error text 12px `danger`; RTL-aware icons.
- **Badge** — status colors from the palette; `rounded-full px-2.5 py-0.5 text-xs font-medium`.
- **Card** / **KpiCard** (label, value, delta %, small icon).
- **DataTable** — server pagination, sortable headers, row actions menu, bulk selection checkbox column, empty state illustration + text.
- **KanbanBoard** — columns per status; card shows name, masked phone, source, priority dot; drag via pointer events; mobile fallback "move" menu per card.
- **Modal** / **ConfirmDialog** / **Drawer** (lead details; slides from the END side).
- **DropdownMenu** — glassmorphism on tablet/mobile, plain on desktop.
- **Tabs**, **Toast** (success/error/info, top-center on mobile, bottom-start on desktop), **Skeleton**, **EmptyState**, **ErrorState** (retry), **Pagination**, **FileUpload** (drag-drop, MIME restricted).
- **Charts (SVG, no deps)** — `BarChart`, `LineChart` (area fill 12% primary), `DonutChart`, `FunnelChart`, `ProgressRing/Bar`. Tooltips via title attrs; axis labels 11px secondary.

## 6. i18n

- Dictionaries: `src/dictionaries/ar.ts` and `en.ts` — one flat key namespace, typed.
- Route pattern: `/[locale]/...` with locale ∈ {ar, en}; default `ar`.
- Number/currency formatting: `Intl.NumberFormat('ar-EG-u-nu-latn', {style:'currency', currency:'EGP'})`.
- Dates: `Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB')`.

## 7. UX states (mandatory everywhere)

1. Loading — skeletons for tables/cards, spinner in buttons on submit.
2. Empty — friendly Arabic text + primary CTA.
3. Error — red banner or inline, with retry when actionable.
4. Success — toast (auto-dismiss 4s) + optimistic UI where safe.
5. Confirmation — dialog for destructive/irreversible actions.

## 8. Accessibility

- Interactive elements ≥ 40px touch target on mobile.
- `aria-label` on icon-only buttons; focus visible (`focus-visible:ring-2 ring-primary`).
- Modals trap focus, close on Esc; toasts `role="status"`.

## 9. PWA

- `manifest.webmanifest` with brand name, both locales, theme `#0F766E`.
- Icon set 192/512 (+maskable). Offline service worker is a future enhancement, not claimed.

## 10. Motion

Transitions: 150ms `ease-out` for hover/focus; 200ms for modals/drawers; no parallax, no autoplay carousels.
