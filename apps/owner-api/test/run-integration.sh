#!/usr/bin/env bash
# Owner-console API integration tests. Requires the MAIN test database to be
# already migrated (apps/api/test/run-integration.sh runs first — they share
# the database). Reuses its schema + plans + RLS policies.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
API_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
ROOT_DIR="$(cd "$API_DIR/../.." && pwd)"

: "${OWNER_DATABASE_URL_TEST:?OWNER_DATABASE_URL_TEST must point to the migrated test database}"
: "${DATABASE_URL_TEST_MIGRATOR:?DATABASE_URL_TEST_MIGRATOR must point to the migrated test database (fixture role)}"
export OWNER_DATABASE_URL="$OWNER_DATABASE_URL_TEST"
export DATABASE_URL_TEST_MIGRATOR
export NODE_ENV=test
export OWNER_JWT_ACCESS_SECRET="${OWNER_JWT_ACCESS_SECRET:-test_owner_secret_change_me_32chars}"
export APP_ENCRYPTION_KEY="${APP_ENCRYPTION_KEY:-00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff}"
export AUDIT_HASH_PEPPER="${AUDIT_HASH_PEPPER:-ffeeddccbbaa99887766554433221100ffeeddccbbaa99887766554433221100}"
export COOKIE_SECURE=false
export STORAGE_DIR="${STORAGE_DIR:-/tmp/insent-test-storage}"

cd "$API_DIR"
# the owner API imports @insent/shared (audit hashing) — build it first
(cd "$ROOT_DIR" && npm -w @insent/shared run build)
npx vitest run --config vitest.integration.config.ts "$@"
