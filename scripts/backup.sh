#!/usr/bin/env bash
# Nightly logical backup of the CRM database. Run from cron:   0 2 * * * /path/to/scripts/backup.sh
# Needs DATABASE_URL (or PG* vars) and pg_dump. Keeps the newest $KEEP dumps.
set -euo pipefail
DIR="${BACKUP_DIR:-./backups}"; KEEP="${KEEP:-14}"
mkdir -p "$DIR"
FILE="$DIR/crm-$(date +%Y%m%d-%H%M%S).dump"
pg_dump --format=custom --no-owner "${DATABASE_URL%%\?*}" > "$FILE"
echo "wrote $FILE ($(du -h "$FILE" | cut -f1))"
ls -1t "$DIR"/crm-*.dump | tail -n +$((KEEP + 1)) | xargs -r rm --
# Restore:  pg_restore --clean --if-exists --no-owner -d "$DATABASE_URL" backups/crm-YYYYMMDD-HHMMSS.dump
