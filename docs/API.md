# Insent CRM — API Contract (v1)

Base URL (dev): `http://localhost:4000/v1` — main tenant API
Base URL (dev): `http://localhost:4100/v1` — owner console API (isolated realm)

All responses are JSON with the error envelope `{ statusCode, code, message, details?, path }`.
Dates are ISO 8601. Money is in EGP.

**Auth**: cookie session (`insent_at` access token, `insent_rt` refresh — path `/v1/auth`).
Every mutating request must send the `X-Insent-Client: web` header (CSRF protection).
The API also accepts `Authorization: Bearer <access-token>`.

---

## 1. Auth — main API

| Method | Path | Auth | Body | Notes |
|---|---|---|---|---|
| POST | `/auth/register` | public | `{companyName, fullName, email, phone?, password, locale?}` | Creates tenant + admin, 14-day trial, session cookies |
| POST | `/auth/login` | public | `{email, password, workspaceId?}` | 409 `MULTIPLE_WORKSPACES` when email is in several companies |
| POST | `/auth/login/2fa` | public | `{mfaToken, code}` | Second step when 2FA enabled |
| POST | `/auth/refresh` | refresh cookie | — | Rotates refresh; replay revokes the family |
| POST | `/auth/logout` | user | — | Revokes the session family |
| GET | `/auth/me` | user | — | `{user, tenant, subscription {status, plan, usage{users,units,importExportUsed,importExportLimit}}, subscriptionActive, permissions[]}` |
| POST | `/auth/password/forgot` | public | `{email}` | Sends reset email when SMTP configured |
| POST | `/auth/password/reset` | public | `{token, password}` | |
| POST | `/auth/password/change` | user | `{currentPassword, newPassword}` | Revokes all sessions |
| POST | `/auth/2fa/setup` | user | — | `{otpauthUrl, qrDataUrl}` (not yet active) |
| POST | `/auth/2fa/enable` | user | `{code}` | Activates 2FA |
| POST | `/auth/2fa/disable` | user | `{password, code}` | |

## 2. Leads

| Method | Path | Permission | Notes |
|---|---|---|---|
| GET | `/leads?q&status&priority&sourceId&projectId&assignedTo&unassigned&overdue&from&to&page&pageSize&sort` | `leads.view` | Paginated; phones masked for SALES |
| GET | `/leads/kanban` | `leads.view` | All 9 status columns |
| GET | `/leads/duplicates` | `leads.view.duplicates` | Duplicate groups by phone |
| POST | `/leads/duplicates/merge` | `leads.merge` | `{sourceId, targetId}` |
| POST | `/leads/import` (multipart `file`) | `leads.import` | CSV; Arabic/English headers; 2 combined ops per trial |
| GET | `/leads/export?...` | `leads.export` | CSV download; same trial limit |
| POST | `/leads/bulk` | `leads.update` | `{ids[], action: assign\|status\|delete, userId?, status?}` |
| POST | `/leads` | `leads.create` | 409 `DUPLICATE_LEAD` on same phone |
| GET | `/leads/:id` | `leads.view` | Detail + notes + activities + tasks + calls |
| PATCH | `/leads/:id` | `leads.update` | 400 `INVALID_TRANSITION` on illegal status move |
| POST | `/leads/:id/status` | `leads.update.status` | The SALES employee endpoint |
| POST | `/leads/:id/assign` | `leads.assign` | `{userId, reason?}` |
| POST | `/leads/:id/notes` | `leads.notes.create` | `{body}` |
| DELETE | `/leads/:id` | `leads.delete` | Soft delete, admin only |
| GET | `/leads/:id/activities` | `leads.view` | |

Lead DTO (list item): `{id, fullName, phone, phoneMasked, email, status, priority, sourceId, sourceName, campaignId, projectId, projectName, assignedSalesId, assignedSalesName, assignedManagerId, budgetEgp, preferredLocation, preferredUnitType, lastContactedAt, nextFollowUpAt, createdAt, updatedAt}`

## 3. Pipeline

| Method | Path | Permission |
|---|---|---|
| GET | `/pipeline` | `pipeline.view` — `{columns: {NEW|QUALIFIED|NEGOTIATION|BOOKING|CONTRACT|WON|LOST: Deal[]}, summary}` |
| POST | `/pipeline` | `pipeline.manage` |
| PATCH | `/pipeline/:id` | `pipeline.manage` |
| POST | `/pipeline/:id/stage` | `pipeline.manage` — `{stage, lostReason?}` |
| DELETE | `/pipeline/:id` | `pipeline.manage` |

## 4. Tasks / Calendar

| Method | Path | Permission |
|---|---|---|
| GET | `/tasks?bucket=today\|overdue\|upcoming\|all\|completed&assigneeId&status&type&leadId&page` | `tasks.view` — meta includes `uncontactedNewLeads` |
| POST | `/tasks` | `tasks.create` |
| PATCH | `/tasks/:id` | `tasks.update` |
| POST | `/tasks/:id/complete` | `tasks.complete` |
| GET | `/calendar?from&to` | `calendar.view` |
| POST | `/calendar` · `PATCH /calendar/:id` · `DELETE /calendar/:id` | `calendar.create/update/delete` |

## 5. Projects & Units

| Method | Path | Permission |
|---|---|---|
| GET | `/projects?q` | `projects.view` — items include availability counts |
| POST/PATCH/DELETE | `/projects[/:id]` | `projects.manage` |
| POST | `/projects/:id/images` (multipart) | `projects.manage` |
| GET | `/projects/:id/units` | `units.view` |
| GET | `/units?projectId&status&q&page` | `units.view` — response includes `usage {used, limit, unlimited, remaining}` |
| GET | `/units/usage` | `units.view` |
| POST | `/units` | `units.manage` — 403 `UNIT_QUOTA_EXCEEDED` |
| PATCH | `/units/:id` | `units.manage` |
| POST | `/units/:id/reserve` | `units.reserve` — `{leadId, hold?}` |
| POST | `/units/:id/sold` · `DELETE /units/:id` | `units.manage` |

## 6. Campaigns / Integrations

| Method | Path | Permission |
|---|---|---|
| GET/POST/PATCH/DELETE | `/campaigns[/:id]` | `campaigns.view` / `campaigns.manage` |
| GET | `/integrations` | `integrations.view` — statuses + masked hints + webhookUrl |
| POST | `/integrations/:provider/connect` | `integrations.manage` — `{credentials}`; stays `PENDING_CONFIGURATION` until owner approval |
| POST | `/integrations/:provider/disconnect` | `integrations.manage` |
| POST | `/integrations/:provider/sync` | `integrations.manage` — 400 `NOT_CONNECTED` |
| POST | `/webhooks/:provider/:tenantId` | public — HMAC signature verified |

Providers: `META_MARKETING`, `FACEBOOK_LEAD_ADS`, `INSTAGRAM`, `TIKTOK_LEADS`, `WHATSAPP_CLOUD`.

## 7. Automation / Goals / Reports / AI

| Method | Path | Permission |
|---|---|---|
| GET/POST/PATCH/DELETE | `/automations[/:id]` + GET `/automations/:id/executions` | `automations.view/manage` |
| GET/POST/DELETE | `/goals[/:id]` + GET `/goals/progress` | `goals.view/manage` |
| GET | `/reports/dashboard?period=today\|yesterday\|week\|month\|custom&from&to` | `reports.view` — KPIs, funnel, sources, dailySeries, leaderboard |
| GET | `/reports/sources` | `analytics.view` — current vs previous period |
| GET | `/reports/performance` `/reports/lost-reasons` `/reports/follow-up` | `reports.view` |
| GET | `/ai/status` | `ai.view` — `configured:false` until provider is set |
| POST | `/ai/calls` | `calls.log` — `{leadId?, direction, durationSec, outcome?, consentObtained, transcript?}` |
| GET | `/ai/calls?leadId` | `ai.view` |
| POST | `/ai/calls/:id/analyze` | `ai.view` — `{kind: SUMMARY\|SENTIMENT\|OBJECTION\|COACHING\|NEXT_ACTION}` |
| GET | `/ai/analyses?leadId` | `ai.view` |

## 8. Team / Tenants / Billing / Support / Audit / Notifications

| Method | Path | Permission |
|---|---|---|
| GET | `/users` | `team.view` (scoped: admin all, manager team, sales self) |
| POST | `/users` | `team.create.sales` (managers can only create sales under themselves) |
| PATCH | `/users/:id` | `team.manage` OR `team.create.sales` |
| GET | `/users/:id/performance` | |
| POST/DELETE | `/users/:id/whatsapp` | per-user WhatsApp Cloud connection (encrypted at rest) |
| GET | `/tenants/me` · PATCH `/tenants/me` | `billing.view` / `settings.manage` |
| POST | `/tenants/me/logo` (multipart) | `settings.manage` |
| GET/PATCH | `/tenants/me/distribution` | smart distribution config + quotas |
| GET/PATCH | `/tenants/me/notifications` | user notification prefs |
| GET (public) | `/billing/plans` | three EGP plans + discount table |
| GET (public) | `/billing/instapay` | payment instructions (pending owner config) |
| POST | `/billing/preview` | `{planId, months, users?}` → transparent breakdown |
| POST | `/billing/payments` | `billing.manage` — `{planId, months, referenceNumber?}` |
| POST | `/billing/payments/:id/receipt` (multipart) | receipt upload — never activates |
| POST | `/billing/payments/:id/cancel` | cancel own PENDING payment |
| GET | `/billing/payments` | history |
| GET | `/billing/subscription` | status + usage |
| GET/POST | `/support/tickets` (+ `/:id`, `/:id/reply`, `/:id/close`) | `support.view/create` |
| GET | `/audit?entity&action&page` | `audit.view` (scoped) |
| GET | `/audit/verify` | tamper-evidence check |
| GET | `/notifications?unreadOnly` · `POST /notifications/:id/read` · `POST /notifications/read-all` | |
| GET (public) | `/health` | `{status, checks, version}` |

## 9. Owner console API (separate app, port 4100)

Mandatory 2FA. Cookies: `insent_owner_at` (10 min) + `insent_owner_rt` (path `/v1/auth`), SameSite=Strict. Optional IP allowlist via `OWNER_IP_ALLOWLIST`.

| Method | Path | Notes |
|---|---|---|
| POST | `/auth/login` | `{email, password}` → `{mustEnroll2FA:true, enrollToken}` on first login, or `{mfaRequired:true, mfaToken}` |
| POST | `/auth/2fa/enroll` · `/auth/2fa/complete` | first-login enrollment; session only after a valid code |
| POST | `/auth/login/2fa` | `{mfaToken, email, code}` → session |
| POST | `/auth/refresh` · `/auth/logout` · GET `/auth/me` | |
| GET | `/companies?status&q&page` | list with subscription + usage |
| GET | `/companies/:id` | full detail incl. users + payments |
| POST | `/companies/:id/status` | `{status: ACTIVE\|SUSPENDED}` — suspension revokes tenant sessions |
| GET | `/payments?status=PENDING&page` | review queue with receipt metadata |
| GET | `/payments/:id` · `/payments/:id/receipt?receiptId=` | receipt file stream |
| POST | `/payments/:id/approve` | **activates the subscription transactionally** |
| POST | `/payments/:id/reject` | `{reason}` (required) |
| GET | `/stats/dashboard` | companies, active subs, trials, expired, pending, MRR, storage, users, units |
| GET | `/audit?page` | owner operations log |
