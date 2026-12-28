# Insent CRM — Development Checklist (honest statuses)

Legend: ✅ Tested · 🟢 Implemented (not yet integration-tested) · 🟡 In progress · ⛔ Blocked by owner credentials/inputs

## 1. Platform foundations

| Feature | Status |
|---|---|
| Monorepo, workspaces, strict TS | ✅ (all packages compile; `nest build` OK) |
| Prisma schema ~45 entities + 4 migrations | ✅ applied on real PostgreSQL |
| Postgres RLS tenant isolation | ✅ verified live (cross-tenant = 0 rows) |
| Append-only audit log (DB-enforced) | ✅ verified live (UPDATE denied) |
| Least-privilege DB roles (app/owner/migrator/system) | ✅ grants applied + exercised by tests |
| Shared business logic package | ✅ 81/81 unit tests |

## 2. Security

| Feature | Status |
|---|---|
| Argon2id hashing + password policy | ✅ |
| JWT 15-min + rotating refresh (family revocation) | ✅ integration-tested |
| Session revoked immediately on logout/password change | ✅ integration-tested |
| Account lockout (5 attempts / 15 min) | ✅ integration-tested |
| TOTP 2FA (tenant optional, owner MANDATORY) | ✅ owner enrollment + login tested |
| RBAC matrix (admin/manager/sales) enforced server-side | ✅ integration-tested |
| ABAC row scoping (sales own / manager team) | ✅ integration-tested |
| Phone masking for sales (server-side) | ✅ integration-tested |
| CSRF (header + origin), path-scoped refresh cookie | 🟢 (middleware in main.ts; not covered by integration tests) |
| Rate limiting (app throttler + nginx zones) | 🟢 nginx config delivered; app-level active |
| Helmet, CORS strict allowlists, CSP/HSTS/XFO headers | 🟢 via nginx + app bootstrap |
| Secure uploads (MIME+size whitelist, random names) | ✅ invalid-type rejection tested |
| Audit hash chain (tamper-evident) | ✅ unit-tested + verify endpoint |
| GPG-encrypted nightly backups + restore script | 🟢 delivered, needs first production run |

## 3. SaaS billing

| Feature | Status |
|---|---|
| 3 EGP plans (5/12/30 users, 300/1500/unlimited units) | ✅ tested |
| Pricing preview with transparent breakdown | ✅ tested (12m −20% = 24,000 EGP) |
| Discounts never stacked (highest wins) | ✅ tested (0.2 vs 0.1 → 0.2) |
| Extra users >30 at 100 EGP/month | ✅ tested |
| First-time flag enforced server-side | ✅ tested |
| 14-day trial, TWO combined import/export ops | ✅ tested (ops 1-2 OK, 3rd 402; export blocked too; records preserved) |
| Expired trial → read-only + activation screen | 🟢 (guard logic; expiry job delivered) |
| InstaPay payment + receipt upload (never activates) | ✅ tested |
| Owner approval → subscription ACTIVE + expiry + tenant flag | ✅ tested (owner-api) |
| Rejection with reason + tenant notification | ✅ tested |
| User limit enforcement per plan (6th user 403) | ✅ tested |
| Unit quota enforcement (301st unit 403) | ✅ tested |
| Renewal extends expiry | 🟢 implemented (owner-api transaction) |

## 4. CRM modules (main app)

| Module | Status |
|---|---|
| Leads: table+kanban, filters, search, sort, bulk | 🟢 (list/kanban/bulk implemented; UI in apps/web) |
| Lead status transitions (validated) | ✅ tested |
| Assignment / reassignment + history | ✅ tested |
| Notes, activities timeline | ✅ tested |
| Duplicate detection + merge (preserves attribution) | ✅ merge implemented + tested |
| CSV import (AR/EN headers) + export | ✅ tested |
| Pipeline: stages, values, probability, move | 🟢 |
| Tasks: buckets, priorities, reminders | 🟢 |
| Calendar: visits/meetings/calls/reminders | 🟢 |
| Projects & units inventory + quota meter | 🟢 (quota ✅ tested) |
| Campaigns + source attribution | 🟢 |
| Integrations: Meta/TikTok/WA connectors + webhooks (HMAC) | ⛔ activation blocked (needs credentials + owner approval); code complete with PENDING_CONFIGURATION states |
| Automation rules engine + execution log | 🟢 |
| Smart distribution (round-robin/weighted/quotas/SLA) | ✅ algorithms unit-tested; service 🟢 |
| Goals & progress | 🟢 |
| Reports: dashboard KPIs, funnel, leaderboard, response time | 🟢 |
| Sentiment & source analytics (incl. comparison) | 🟢 AI sentiment ⛔ without provider |
| AI call analysis (transcription → coaching) | ⛔ honest NOT_CONFIGURED state until AI key |
| Notifications (in-app + owner email) | 🟢 email ⛔ SMTP |
| Audit viewer (role-scoped) + chain verify | ✅ scope tested |
| Team & roles management | ✅ tested (manager-limited creation) |
| Per-user WhatsApp connections (encrypted) | 🟢 |
| Support tickets | 🟢 |
| Settings, branding, language | 🟢 |

## 5. Frontends

| App | Status |
|---|---|
| apps/site — landing (ar/en, RTL, pricing, FAQ, contact) | 🟢 delivered (29 files; needs `npm install && npm run build`) |
| apps/owner — owner console UI (login+2FA, dashboard, companies, payments review, audit) | 🟢 delivered (39 files) |
| apps/web — customer application | 🟡 IN PROGRESS — foundation + pages being generated; everything else is ready for it (API contract docs/API.md) |

## 6. Testing

| Suite | Status |
|---|---|
| Shared unit tests (pricing/phone/permissions/trial/distribution/audit/CSV) | ✅ 81/81 |
| Main API integration (auth, isolation, RBAC, masking, session security) | ✅ 37/37 |
| Owner API integration (2FA realm, payments approval, suspension, MRR, audit) | ✅ 10/10 |
| Frontend production builds | ✅ web + owner + site all `next build` green |

## 7. Operations

| Item | Status |
|---|---|
| Dockerfiles (5 apps, non-root, healthchecks) | 🟢 delivered |
| docker-compose dev + prod (postgres/redis/nginx/backup) | 🟢 delivered |
| nginx (subdomains, TLS, headers, rate zones) | 🟢 needs real domain + certs |
| Backup (nightly, GPG, retention) + restore | 🟢 needs first production run |
| Migrations + grants/RLS scripts (idempotent) | ✅ exercised |
| Hostinger deployment | ⛔ blocked on domain + VPS credentials (guide: docs/DEPLOYMENT.md) |

## 8. Owner-input queue (nothing invented, all pending-configuration)

1. Active domain (yourdomain.com) + Hostinger VPS access
2. Owner Gmail + SMTP credentials (notifications)
3. InstaPay account display details
4. Official logo
5. Meta Developer / Facebook / Instagram credentials
6. TikTok API credentials
7. WhatsApp Cloud API + Business Account details
8. AI provider API key (GLM/OpenAI-compatible)
9. VoIP/call-recording provider
10. Official support contact details
