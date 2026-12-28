/* Integration key: reliable unique upserts incl. tenant-level rows (userId NULL) */

-- DropIndex
DROP INDEX IF EXISTS "integrations_tenantId_provider_userId_key";

-- AlterTable
ALTER TABLE "integrations" ADD COLUMN "integrationKey" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "integrations_integrationKey_key" ON "integrations"("integrationKey");
