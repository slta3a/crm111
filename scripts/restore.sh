#!/usr/bin/env bash
# =============================================================================
# Restore a database dump produced by scripts/backup.sh.
#   bash scripts/restore.sh backups/daily/insent-20260101-023000.dump[.gpg]
# WARNING: overwrites the current database content. Take a fresh backup first.
# =============================================================================
set -euo pipefail

DUMP="${1:?usage: restore.sh <path/to/insent-….dump[.gpg]> [gpg-recipient]}"
DB_URL="${DATABASE_URL_MIGRATIONS:?set DATABASE_URL_MIGRATIONS in .env}"

TMP="$(mktemp -d)"
FILE="$DUMP"
if [[ "$DUMP" == *.gpg ]]; then
  gpg --batch --yes --decrypt --output "$TMP/insent.dump" "$DUMP"
  FILE="$TMP/insent.dump"
fi

read -r -p "This REPLACES the current database. Continue? [y/N] " confirm
[[ "$confirm" == "y" || "$confirm" == "Y" ]] || { echo "aborted"; exit 1; }

echo "→ restoring…"
pg_restore --clean --if-exists --no-owner --role=insent_migrator --dbname="$DB_URL" "$FILE"
echo "✓ restore complete. Re-apply hardening if the dump predates it:"
echo "  bash scripts/migrate.sh   (idempotent grants + RLS)"
rm -rf "$TMP"
