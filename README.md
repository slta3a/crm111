# Insent CRM 2026

**Multi-tenant real-estate SaaS CRM for the Egyptian market** — Arabic-first (RTL), English secondary, EGP billing, manual InstaPay subscription activation, and a separately secured owner console.

## What's inside (npm-workspaces monorepo)

| App / package | Purpose | Status |
|---|---|---|
| `apps/api` | Main tenant REST API (NestJS + Prisma + PostgreSQL, all 15 CRM modules) | ✅ builds; 37 integration tests green |
| `apps/owner-api` | Owner console API — isolated realm, mandatory 2FA, payment approvals | ✅ builds; 10 integration tests green |
| `apps/web` | Customer application (Next.js 14, RTL/LTR PWA — 20 module pages) | ✅ production build green |
| `apps/owner` | Owner console UI (Next.js 14) | ✅ production build green |
| `apps/site` | Public landing website (Next.js 14, ar/en) | ✅ production build green |
| `packages/shared` | Pricing engine, permissions, phone masking, trial rules, distribution, audit hashing | ✅ 81 unit tests green |
| `packages/db` | Prisma schema (~45 entities), migrations, RLS policies, seeders | ✅ applied & verified on PostgreSQL 17 |

## Quick start (development)

```bash
npm install
cp .env.example .env                                 # dev values ready out of the box
docker compose -f docker-compose.dev.yml up -d      # postgres + redis (+ roles)
bash scripts/migrate.sh                             # schema + grants + RLS
cd packages/db && npx tsx prisma/seed-plans.ts       # required plans
npx tsx prisma/seed.ts                               # optional demo data (dev only)
npm run dev:api    # :4000
npm run dev:web    # :3000
```
Demo logins after seeding: `admin@sakan.test / Dev#2026pass` (admin), `mona@sakan.test` (manager), `sales1@sakan.test` (sales).

## Tests

```bash
npm run test:shared                                   # 81 unit tests
npm -w @insent/api run test:integration               # 37 e2e tests (needs test DB — see apps/api/test/run-integration.sh)
npm -w @insent/owner-api run test:integration         # 10 owner-console tests
```
Verified on this build: **128/128 tests passing** against a real PostgreSQL with RLS active.

## Documentation

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — system design, data model, tenancy
- [docs/API.md](docs/API.md) — full REST contract (tenant + owner)
- [docs/SECURITY.md](docs/SECURITY.md) — security architecture (25 controls mapped)
- [docs/DESIGN-SYSTEM.md](docs/DESIGN-SYSTEM.md) — palette, components, RTL rules
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) — Hostinger VPS guide, TLS, backups
- [docs/CHECKLIST.md](docs/CHECKLIST.md) — honest feature status matrix

## Production

```bash
cp .env.example .env   # fill real secrets (openssl rand -hex 32)
docker compose -f docker-compose.prod.yml up -d --build
bash scripts/migrate.sh
```
Then follow docs/DEPLOYMENT.md (TLS certificates, first owner account, DNS).

## Pending owner inputs (clearly marked, never invented)

Domain + VPS access · owner Gmail/SMTP · InstaPay display details · official logo · Meta/TikTok/WhatsApp API credentials · AI provider key · telephony provider · support contacts. Each has a complete adapter returning explicit "pending configuration" states.
