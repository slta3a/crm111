#!/bin/sh
# Backup service entrypoint: daily 02:30 UTC run of backup.sh, then sleep.
set -e

echo "insent backup scheduler starting (daily 02:30 UTC)"
while true; do
  NOW=$(date +%H%M)
  if [ "$NOW" -ge 0230 ] && [ ! -f "/tmp/last-run-$(date +%Y%m%d)" ]; then
    /bin/sh /scripts/backup.sh && touch "/tmp/last-run-$(date +%Y%m%d)" || true
  fi
  sleep 3600
done
