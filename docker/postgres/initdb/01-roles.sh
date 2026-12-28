#!/bin/bash
# =============================================================================
-- Creates the least-privilege PostgreSQL roles used by Insent CRM.
-- Runs inside the postgres container on first boot (docker-entrypoint-initdb.d)
-- Passwords come from the container environment (see docker-compose.prod.yml).
-- =============================================================================
set -euo pipefail

: "${APP_DB_PASSWORD:?APP_DB_PASSWORD is required}"
: "${OWNER_DB_PASSWORD:?OWNER_DB_PASSWORD is required}"
: "${SYSTEM_DB_PASSWORD:?SYSTEM_DB_PASSWORD is required}"

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<-EOSQL
  CREATE ROLE insent_app     LOGIN PASSWORD '${APP_DB_PASSWORD}' NOBYPASSRLS;
  CREATE ROLE insent_owner   LOGIN PASSWORD '${OWNER_DB_PASSWORD}' BYPASSRLS;
  CREATE ROLE insent_system LOGIN PASSWORD '${SYSTEM_DB_PASSWORD}' NOBYPASSRLS;
EOSQL

echo "Insent CRM database roles created."
