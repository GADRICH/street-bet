#!/usr/bin/env bash
# Nightly database backup to S3 (run by cron as root with /etc/streetbet.env loaded).
set -euo pipefail
: "${BACKUP_BUCKET:?Set BACKUP_BUCKET in /etc/streetbet.env}"
DB="${DB_PATH:-/var/lib/streetbet/streetbet.db}"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
sqlite3 "$DB" ".backup '$TMP/streetbet.db'"   # a safe copy even while the game is running
gzip "$TMP/streetbet.db"
aws s3 cp "$TMP/streetbet.db.gz" "s3://$BACKUP_BUCKET/streetbet-$(date -u +%Y%m%d-%H%M%S).db.gz" --only-show-errors
echo "$(date -u) backup uploaded"
