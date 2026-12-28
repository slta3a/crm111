#!/usr/bin/env bash
# =============================================================================
# Production migration runner.
# Loads the root .env, runs `prisma migrate deploy` as the schema owner
# (insent_migrator), then applies post-migration hardening SQL
# (least-privilege grants, append-only audit, RLS policies).
# =============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
ENV_FILE="${ROOT_DIR}/.env"

if [ ! -f "$ENV_FILE" ]; then
  echo "ERROR: $ENV_FILE not found. Copy .env.example to .env first." >&2
  exit 1
fi

set -a
# shellcheck disable=SC1090
source "$ENV_FILE"
set +a

: "${DATABASE_URL_MIGRATIONS:?DATABASE_URL_MIGRATIONS must be set in .env}"

cd "$ROOT_DIR/packages/db"

# Prisma reads DATABASE_URL for its datasource; migrations must run as the
# schema owner (insent_migrator), not the app role.
export DATABASE_URL="$DATABASE_URL_MIGRATIONS"

echo "→ Running prisma migrate deploy…"
npx prisma migrate deploy --schema prisma/schema.prisma

echo "→ Applying post-migration SQL (grants, audit append-only, RLS)…"
# prisma db execute runs the SQL through the same engine as migrations —
# no local psql installation required.
npx prisma db execute \
  --file prisma/sql/post-migrate.sql \
  --schema prisma/schema.prisma

echo "✓ Migrations and hardening applied."

echo "✓ Migrations and hardening applied."
