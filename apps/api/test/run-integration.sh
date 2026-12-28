#!/usr/bin/env bash
# =============================================================================
# Integration test runner.
# Boots a dedicated test database (fresh schema + RLS policies), then runs
# the vitest integration suites through the REAL Nest application.
#
# Requires a local PostgreSQL. In the repository root:
#   DATABASE_URL_TEST=postgresql://user:pass@localhost:5432/insent_test
# =============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
API_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
ROOT_DIR="$(cd "$API_DIR/../.." && pwd)"

export DATABASE_URL="${DATABASE_URL_TEST:?DATABASE_URL_TEST must point to a disposable test database}"
# Migrations run as the schema-owner role (PostgreSQL 15+ denies CREATE on
# public schema to non-owners); point it at the same test database.
MIGRATOR_URL="${DATABASE_URL_TEST_MIGRATOR:-$DATABASE_URL_TEST}"
export NODE_ENV=test
export JWT_ACCESS_SECRET="${JWT_ACCESS_SECRET:-test_access_secret_change_me_32chars}"
export OWNER_JWT_ACCESS_SECRET="${OWNER_JWT_ACCESS_SECRET:-test_owner_secret_change_me_32chars}"
export APP_ENCRYPTION_KEY="${APP_ENCRYPTION_KEY:-00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff}"
export AUDIT_HASH_PEPPER="${AUDIT_HASH_PEPPER:-ffeeddccbbaa99887766554433221100ffeeddccbbaa99887766554433221100}"
export COOKIE_SECURE=false
export TRIAL_DAYS=14
export TRIAL_IMPORT_EXPORT_LIMIT=2
export AI_PROVIDER=none
export STORAGE_DIR=/tmp/insent-test-storage

cd "$API_DIR"

# create the test database if missing (psycopg via psql when available)
if command -v psql >/dev/null 2>&1; then
  DB_NAME=$(echo "$DATABASE_URL" | sed -E 's|.*/([^/?]+)(\?.*)?$|\1|')
  psql "${DATABASE_URL%/*}/postgres" -tc "SELECT 1 FROM pg_database WHERE datname='$DB_NAME'" | grep -q 1 \
    || psql "${DATABASE_URL%/*}/postgres" -c "CREATE DATABASE \"$DB_NAME\"" || true
fi

echo "→ resetting test database (fresh schema every run)…"
DATABASE_URL="$MIGRATOR_URL" npx prisma migrate reset --force --skip-generate --skip-seed \
  --schema "$ROOT_DIR/packages/db/prisma/schema.prisma"

echo "→ applying RLS/grants…"
DATABASE_URL="$MIGRATOR_URL" npx prisma db execute \
  --file "$ROOT_DIR/packages/db/prisma/sql/post-migrate.sql" \
  --schema "$ROOT_DIR/packages/db/prisma/schema.prisma" \
  || echo "  (roles may not exist in local test db — continuing)"

echo "→ building @insent/shared (test sources import it)…"
(cd "$ROOT_DIR" && npm -w @insent/shared run build)

echo "→ seeding plans…"
DATABASE_URL="$MIGRATOR_URL" npx tsx "$ROOT_DIR/packages/db/prisma/seed-plans.ts"

echo "→ running integration tests…"
# The app itself connects as the app role (RLS applies during tests).
npx vitest run --config vitest.integration.config.ts "$@"
