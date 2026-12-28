# Insent CRM 2026 — Architecture

## 1. System overview

Insent CRM is a **multi-tenant real-estate SaaS platform** for the Egyptian market
(Arabic-first, RTL, EGP). One deployment serves many real-estate companies, each
with an isolated workspace: own users, leads, projects/units, campaigns, reports,
integrations and subscription.

```
                        ┌──────────────────────────────────────────────┐
   visitors ───────────▶ │ site.yourdomain.com   (Next.js landing)      │
   sales teams ────────▶ │ app.yourdomain.com    (Next.js web app, PWA) │
   platform owner ─────▶ │ owner.yourdomain.com  (Next.js console)      │
                        └───────────────┬──────────────────────────────┘
                                        │  nginx (TLS, HSTS, CSP, rate limits)
                        ┌───────────────┴───────────────┐
                        │ api.yourdomain.com            │
                        │  ├─ apps/api        :4000     │  tenant realm (JWT, cookies)
                        │  └─ apps/owner-api  :4100     │  OWNER realm (2FA mandatory,
                        └───────┬───────────────────────┘  own JWT audience, IP allowlist)
                                │ Prisma (least-privilege roles)
                        ┌───────┴────────┐   ┌───────────┐
                        │ PostgreSQL 17  │   │ Redis 7   │
                        │ + Row-Level    │   │ (optional │
                        │   Security     │   │  queues)  │
                        └────────────────┘   └───────────┘
                        Storage volume (receipts, logos, recordings)
```

## 2. Monorepo layout (npm workspaces)

```
insent-crm/
├── apps/
│   ├── api/          NestJS — main tenant REST API (all 15 CRM modules)
│   ├── owner-api/     NestJS — separate owner console API (isolated realm)
│   ├── web/           Next.js 14 — the customer application (RTL/LTR PWA)
│   ├── owner/          Next.js 14 — owner console UI
│   └── site/           Next.js 14 — public landing website
├── packages/
│   ├── shared/         business logic: pricing engine, permissions matrix,
│   │                   Egyptian phone normalization/masking, trial rules,
│   │                   distribution algorithms, audit hashing, CSV, types
│   │                   → 81 unit tests
│   └── db/             Prisma schema (~45 entities), migrations, RLS SQL,
│                       plan seeder, dev demo seed
├── docker/            Dockerfiles (5 apps), nginx.conf, postgres initdb roles
├── scripts/           migrate.sh, backup/restore, deploy helpers
└── docs/              this file, API.md, DESIGN-SYSTEM.md, SECURITY.md,
                        DEPLOYMENT.md, CHECKLIST.md
```

## 3. Multi-tenancy — three isolation layers

1. **Application scope (ABAC)** — the tenant id is derived from the verified JWT
   session, NEVER from client input. `ScopeService` narrows every query by role
   (sales → own rows, manager → team rows, admin → tenant).
2. **Database Row-Level Security** — Postgres RLS policies on the jewel tables
   (leads, lead_notes, lead_activities, lead_assignments, distribution_events,
   call_records, units). The API sets `app.tenant_id` per transaction
   (`PrismaService.withTenant`); without it every query returns zero rows.
   **Verified live**: cross-tenant access returns 0 rows; wrong tenant → 0 rows.
3. **Least-privilege roles** — four DB roles: `insent_migrator` (migrations),
   `insent_app` (main API, RLS applies), `insent_owner` (platform tables only,
   BYPASSRLS), `insent_system`. `audit_logs` is append-only (UPDATE/DELETE
   revoked for the app roles) — **verified live**.

Tenant isolation, RBAC, masking and billing flows are covered by 47 integration
tests (37 main API + 10 owner API) running against a real PostgreSQL.

## 4. Authentication & sessions

- Argon2id password hashing; password policy ≥10 chars with letters + digits.
- Short-lived access JWT (15 min, audience `insent-app`) in an HttpOnly cookie.
- Opaque refresh tokens, SHA-256 hashed at rest, **rotated on every use**;
  replay of a revoked token revokes the whole family (tested).
- Logout/password change revoke the token family → access dies immediately
  (the guard checks the family's active session on every request).
- TOTP 2FA (RFC 6238) for tenant users; **mandatory enrollment + login** on the
  owner console. Secrets AES-256-GCM encrypted at rest.
- Account lockout after 5 failed logins (15 min), uniform error messages.
- CSRF: `X-Insent-Client` header + Origin allowlist for cookie-authenticated
  mutations; refresh cookie is path-scoped to `/v1/auth`.
- Rate limiting: NestJS throttler globally + tighter limits on auth endpoints +
  nginx zones at the edge.

## 5. Data model (core entities)

tenants · users · user_sessions · subscriptions · plans · payments ·
payment_receipts · trial_usage · storage_usage · projects · units · leads ·
lead_notes · lead_activities · lead_assignments · lead_sources · campaigns ·
deals · tasks · calendar_events · notifications · automation_rules ·
automation_executions · distribution_configs · distribution_quotas ·
distribution_events · goals · call_records · call_transcriptions · ai_analyses ·
integrations · webhook_events · audit_logs · lead_import_exports ·
support_tickets · ticket_messages · contact_submissions · owner_users ·
owner_sessions · password_reset_tokens

Full schema: `packages/db/prisma/schema.prisma` (with indexes, constraints,
soft-delete policies). 4 migrations + `post-migrate.sql` (grants, append-only
audit, RLS policies).

## 6. Business logic highlights

- **Pricing engine** (`@insent/shared`, unit-tested): plans 500/1000/2500 EGP;
  extra users above 30 at 100 EGP/month; duration discounts (6m −16%, 12m −20%,
  first purchase only, tracked per tenant server-side); volume discounts
  (35+ →10%, 100+ →15%, 1000+ →23%); **never stacked — the highest eligible
  percentage wins**; transparent breakdown returned by `/billing/preview`.
- **Trial**: 14 days, full core access, max TWO combined import/export
  operations enforced with an atomic conditional increment (race-safe);
  unlimited after paid activation; expired trial → read-only + billing screen.
- **InstaPay manual flow**: customer creates payment → uploads receipt → owner
  reviews in the SEPARATE console → approve activates subscription
  transactionally (expiry from paid months, renewal extends, first-time flag
  consumed). A receipt upload alone never activates anything.
- **Lead lifecycle**: 9 statuses with a validated transition matrix, kanban,
  server-side phone masking for sales roles (`010****689`), duplicate
  detection + merge preserving history and latest campaign attribution,
  CSV import (Arabic/English headers) and export.
- **Smart distribution**: round-robin / weighted strategies with daily quotas
  and per-user weights (pure functions, unit-tested), SLA-based reassignment,
  per-tenant configuration.
- **Automation**: rules engine (triggers: lead created/status changed/stale/
  SLA breach/daily; actions: auto-assign, notify role/user, create task,
  WhatsApp send via OFFICIAL Cloud API only — gated on connected integration +
  approved template, otherwise recorded as SKIPPED with reason).
- **AI**: provider-agnostic adapter. `AI_PROVIDER=none` (default) returns an
  explicit `NOT_CONFIGURED` state — the UI shows that honestly. An
  OpenAI-compatible provider (GLM/OpenAI/…) activates transcription, summaries,
  sentiment, the 6 real-estate objection categories (price, down payment,
  location, installments, delivery date, project credibility), coaching and
  next actions.

## 7. External dependencies & blocked integrations

| Dependency | Status |
|---|---|
| PostgreSQL 17, Redis 7, Node 20, Docker | required, configured |
| SMTP email (Gmail) | **blocked** — needs OWNER credentials (SMTP_URL, OWNER_NOTIFY_EMAIL) |
| InstaPay account details | **blocked** — display values only (INSTAPAY_* env) |
| Meta / TikTok / WhatsApp Cloud APIs | **blocked** — per-tenant connectors fully coded; activate after owner approval + credentials |
| AI provider key | **blocked** — set AI_PROVIDER/AI_BASE_URL/AI_API_KEY/AI_MODEL |
| Real domain + Hostinger VPS | **blocked** — deployment ready, awaiting domain/credentials |

See `docs/CHECKLIST.md` for the full feature-level status matrix.
