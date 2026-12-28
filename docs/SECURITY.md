# Insent CRM — Security Architecture

How the 25 hardening requirements from the product specification map to the implementation.

## 1. Identity & sessions
- **Argon2id** password hashing (`@node-rs/argon2`), password policy ≥10 chars, letters+digits, common-password block — `apps/api/src/modules/auth/password.service.ts`, `dto.ts`.
- **Short-lived access JWT** (15 min, audience `insent-app`; owner realm `insent-owner`, 10 min) in HttpOnly cookies.
- **Rotating refresh tokens**: opaque 48-byte tokens, SHA-256 hashed at rest, rotated on every use; replay of a revoked token **revokes the entire family**. Integration-tested.
- **Immediate revocation**: the auth guard checks the token's session family against active sessions on every request — logout/password change/deactivation kill access at once.
- **TOTP 2FA** (RFC 6238, otpauth) — optional for tenant users, **mandatory enrollment on the owner console**; secrets AES-256-GCM encrypted.
- **Account lockout**: 5 failures → 15-minute lock (both realms).
- Password reset: single-use hashed tokens, 1-hour expiry, uniform responses (no account enumeration); dev-only reset-link exposure outside production.

## 2. Tenancy & authorization
- Tenant id is derived **only** from the verified session — never from request bodies.
- **RBAC** permission matrix in `@insent/shared/permissions` enforced by a global `PermissionsGuard` (`@RequirePermissions` / `RequireAnyPermissions`). UI hiding is convenience, never the mechanism.
- **ABAC row scoping** (`ScopeService`): sales → own rows; managers → team rows; admin → tenant.
- **PostgreSQL Row-Level Security** on leads/lead_notes/lead_activities/lead_assignments/distribution_events/call_records/units — `PrismaService.withTenant()` sets the GUC per transaction; zero rows leak without it (verified live).
- **Least-privilege DB roles** — `insent_app` (RLS applies), `insent_owner` (platform tables only, BYPASSRLS, column-scoped UPDATE on payments), `insent_migrator`, `insent_system`.

## 3. Transport & headers
- nginx terminates TLS 1.2/1.3; HTTP→HTTPS redirect; **HSTS** 1 year +includeSubDomains.
- **CSP**, `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy` (no-referrer on the owner console) — `docker/nginx/nginx.conf`.
- Strict **CORS** allowlists per app (owner API: ONLY the console origin).
- **CSRF**: cookie-authenticated mutations require the `X-Insent-Client` header + Origin allowlist; refresh cookie path-scoped to `/v1/auth`; owner cookies SameSite=Strict.

## 4. Input & uploads
- **Zod validation** on every endpoint (same schema library as the frontend).
- **SQL injection**: Prisma parameterized queries only; the single raw call (`set_config`) uses tagged-template parameterization.
- **XSS**: React escaping everywhere; no `dangerouslySetInnerHTML`; CSP as backstop.
- **Uploads**: MIME + extension whitelist per kind, 10 MB cap, random file names, stored outside the web root, served only through authorized endpoints; path-traversal guarded (`StorageService`).

## 5. Rate limiting & abuse
- NestJS throttler (global 300/min; auth 5–10/min) + nginx zones (`auth_zone` 10r/m at the edge) + lockout. Webhooks verified by **HMAC signatures** (Meta X-Hub-Signature-256, TikTok) with constant-time comparison; invalid signatures stored as `signatureValid=false` and dropped.

## 6. Audit & tamper evidence
- Every meaningful action writes to `audit_logs` with HMAC-SHA256(pepper) row hashes (canonical JSON) — `computeAuditHash`.
- The DB role cannot UPDATE/DELETE audit rows (revoked grants — verified).
- Hierarchy visibility: sales see own actions, managers their team, admins company-wide, owner actions in the owner console — `AuditController` + tests.
- `GET /v1/audit/verify` recomputes the chain for the caller's scope.

## 7. Secrets & data at rest
- All secrets via environment (`.env` git-ignored; `.env.example` documents every variable). No secrets in any client bundle — `NEXT_PUBLIC_*` exposes URLs only.
- **Git hygiene**: `.gitignore` excludes `.env*`; a `gitleaks.toml` pre-commit configuration is included for history scanning.
- TOTP secrets and third-party integration credentials are AES-256-GCM encrypted at rest and never returned to any client (masked hints only).
- **Backups**: nightly `pg_dump` with optional GPG encryption, retention 7d/4w/3m (`scripts/backup.sh`), restore runbook (`scripts/restore.sh`).

## 8. Screenshot deterrence (honest scope)
OS-level screenshots cannot be prevented by a web app — we do not claim otherwise. Implemented instead:
- **Server-side phone masking** for sales roles (no raw numbers in API responses).
- **Role-scoped audit history**, restricted exports (sales cannot export), authorized-only file access.
- A **dynamic user watermark component** (name + email + timestamp overlay on sensitive screens) ships in `apps/web` (see DESIGN-SYSTEM/SessionContext usage).
- Disable print via CSS `@media print` rules on sensitive screens.

## 9. Known gaps / owner-blocked items
- SMTP, ad-platform and AI activations are pending owner credentials — they return clear "not configured" states and never fabricate results.
- Multi-instance deployment: the in-memory rate limiter should move to the Redis storage when scaling beyond one node (documented in DEPLOYMENT.md).
