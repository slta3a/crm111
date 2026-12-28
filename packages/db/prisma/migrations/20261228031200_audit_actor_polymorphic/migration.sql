/* audit_logs.actorId is polymorphic (tenant user / owner / system) — drop the wrong FK to owner_users */

-- DropForeignKey
ALTER TABLE "audit_logs" DROP CONSTRAINT IF EXISTS "audit_logs_actorId_fkey";
