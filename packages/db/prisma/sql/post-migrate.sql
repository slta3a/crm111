-- =============================================================================
-- INSENT CRM — Post-migration hardening (idempotent)
-- Run as the schema owner (insent_migrator) AFTER `prisma migrate deploy`.
-- Applies least-privilege grants, append-only audit enforcement and
-- Row-Level Security on tenant "jewel" tables.
-- NOTE: Prisma generates camelCase column names — SQL below uses quoted
-- identifiers accordingly.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Least-privilege grants
-- ---------------------------------------------------------------------------

-- Main API role: full access to tenant application tables, with exceptions:
--  * audit_logs  — INSERT + SELECT only (append-only)
--  * owner_users / owner_sessions — no access at all
--  * payments    — status transitions restricted to owner-safe columns
GRANT USAGE ON SCHEMA public TO insent_app, insent_owner, insent_system;

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO insent_app;

-- Owner realm tables are invisible to the main API.
REVOKE ALL ON "owner_users", "owner_sessions" FROM insent_app;

-- Audit log is append-only for the application.
REVOKE UPDATE, DELETE ON "audit_logs" FROM insent_app;

-- Payments: the app may create payments and let the customer cancel a
-- pending one; approval/rejection fields are written by the owner role only.
REVOKE UPDATE ON "payments" FROM insent_app;
GRANT UPDATE ("status", "referenceNumber", "cancelledAt", "updatedAt") ON "payments" TO insent_app;

-- Plans are read-only for the app.
REVOKE INSERT, UPDATE, DELETE ON "plans" FROM insent_app;

-- ---------------------------------------------------------------------------
-- 2. Owner API role: platform-level tables only
-- ---------------------------------------------------------------------------
GRANT SELECT ON "tenants", "subscriptions", "plans", "payments", "payment_receipts",
  "trial_usage", "storage_usage", "lead_import_exports", "users", "units", "projects"
  TO insent_owner;
GRANT SELECT, INSERT, UPDATE, DELETE ON "owner_sessions" TO insent_owner;
GRANT SELECT, UPDATE ON "owner_users" TO insent_owner;
GRANT UPDATE ON "tenants", "subscriptions" TO insent_owner;
GRANT UPDATE ("status", "reviewedByOwnerId", "reviewedAt", "rejectionReason",
  "subscriptionId", "updatedAt") ON "payments" TO insent_owner;
GRANT INSERT, SELECT ON "audit_logs" TO insent_owner;
GRANT INSERT, SELECT ON "notifications" TO insent_owner;
-- Suspension must kill every tenant session immediately:
GRANT SELECT, UPDATE ON "user_sessions" TO insent_owner;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO insent_app, insent_owner, insent_system;

-- ---------------------------------------------------------------------------
-- 3. Row-Level Security — tenant jewel tables
--    The API sets `app.tenant_id` (transaction-scoped) after deriving the
--    tenant from the authenticated session. If it is unset, every query on
--    these tables returns zero rows (fail-safe).
-- ---------------------------------------------------------------------------
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'leads', 'lead_notes', 'lead_activities', 'lead_assignments',
    'distribution_events', 'call_records', 'units'
  ]
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I', t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I USING (%s) WITH CHECK (%s)',
      t,
      '"tenantId" = NULLIF(current_setting(''app.tenant_id'', true), '''')::uuid',
      '"tenantId" = NULLIF(current_setting(''app.tenant_id'', true), '''')::uuid'
    );
  END LOOP;
END $$;

-- Owner API must bypass RLS legitimately (cross-tenant platform queries).
ALTER ROLE insent_owner BYPASSRLS;

-- System role for maintenance jobs only — explicitly NOT bypass, so jobs
-- must loop tenants through the scoped transaction helper like the API does.
ALTER ROLE insent_system NOBYPASSRLS;
