#!/usr/bin/env bash
# =============================================================================
# Nightly encrypted PostgreSQL backup (runs inside the backup service).
# Keeps: 7 daily, 4 weekly, 3 monthly. Optional GPG encryption when
# BACKUP_GPG_RECIPIENT is set.
# =============================================================================
set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-/backups}"
KEEP_DAILY=7
KEEP_WEEKLY=4
KEEP_MONTHLY=3
STAMP="$(date +%Y%m%d-%H%M%S)"

mkdir -p "$BACKUP_DIR/daily" "$BACKUP_DIR/weekly" "$BACKUP_DIR/monthly"

echo "[$(date -Iseconds)] backup start"
pg_dump --host=postgres --username=insent_migrator --dbname=insent --format=custom \
  --file="/tmp/insent-$STAMP.dump"

if [ -n "${BACKUP_GPG_RECIPIENT:-}" ]; then
  gpg --batch --yes --encrypt --recipient "$BACKUP_GPG_RECIPIENT" \
    --output "/tmp/insent-$STAMP.dump.gpg" "/tmp/insent-$STAMP.dump"
  mv "/tmp/insent-$STAMP.dump.gpg" "$BACKUP_DIR/daily/"
  rm -f "/tmp/insent-$STAMP.dump"
  echo "[$(date -Iseconds)] encrypted dump: daily/insent-$STAMP.dump.gpg"
else
  mv "/tmp/insent-$STAMP.dump" "$BACKUP_DIR/daily/"
  echo "[$(date -Iseconds)] dump (unencrypted — set BACKUP_GPG_RECIPIENT!): daily/insent-$STAMP.dump"
fi

# weekly (Sunday) + monthly (1st) copies
if [ "$(date +%u)" = "7" ]; then
  cp "$BACKUP_DIR/daily/insent-$STAMP.dump"* "$BACKUP_DIR/weekly/" 2>/dev/null || true
fi
if [ "$(date +%d)" = "01" ]; then
  cp "$BACKUP_DIR/daily/insent-$STAMP.dump"* "$BACKUP_DIR/monthly/" 2>/dev/null || true
fi

# retention
ls -1t "$BACKUP_DIR/daily"   | tail -n +$((KEEP_DAILY + 1))   | xargs -I{} rm -f "$BACKUP_DIR/daily/{}"   || true
ls -1t "$BACKUP_DIR/weekly"  | tail -n +$((KEEP_WEEKLY + 1))  | xargs -I{} rm -f "$BACKUP_DIR/weekly/{}"  || true
ls -1t "$BACKUP_DIR/monthly" | tail -n +$((KEEP_MONTHLY + 1)) | xargs -I{} rm -f "$BACKUP_DIR/monthly/{}" || true
echo "[$(date -Iseconds)] backup done, retention applied"
