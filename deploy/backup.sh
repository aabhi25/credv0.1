#!/usr/bin/env bash
# Copies the database safely while the app runs, and keeps 14 days of copies.
# Backups never keep an organization's applicant details past its deletion limit: each run removes,
# from today's copy and every older one, the applicants that would pass the limit before the next run.
set -euo pipefail
shopt -s nullglob
umask 077
db="${CREDCAP_DB:-/var/lib/credcap/credcap.db}"
dir="${CREDCAP_BACKUPS:-/var/backups/credcap}"

out="$dir/credcap-$(date +%Y%m%d-%H%M%S).db"
# Never leave an uncompressed or half-cleaned copy behind, even if a step fails.
trap 'rm -f "$out" "$dir"/credcap-*.db.tmp "$dir"/credcap-*.db.gz.new' EXIT
sqlite3 "$db" ".backup '$out'"
[ "$(sqlite3 "$out" 'PRAGMA integrity_check;')" = ok ]
gzip -f "$out"
find "$dir" -name 'credcap-*.db.gz' -mtime +14 -delete

# update.sh backs up before it adds new columns, so the setting may not exist yet.
has_feature="$(sqlite3 "$db" "SELECT COUNT(*) FROM pragma_table_info('Organization') WHERE name = 'retentionDays';")"
[ "$has_feature" = 1 ] || exit 0
# One DELETE per organization, built by SQLite (quote() makes each ID a safe SQL string). createdAt is
# in milliseconds; a day is taken off the limit because the next run is up to a day away.
now_ms="$(( $(date +%s) * 1000 ))"
cleanup="$(sqlite3 "$db" "SELECT 'DELETE FROM EligibilityCheck WHERE programId IN (SELECT id FROM Program WHERE organizationId = ' || quote(id) || ') AND createdAt < ' || ($now_ms - (retentionDays - 1) * 86400000) || ';' FROM Organization WHERE retentionDays >= 1;")"
[ -n "$cleanup" ] || exit 0
for gz in "$dir"/credcap-*.db.gz; do
  tmp="${gz%.gz}.tmp"
  gunzip -c "$gz" > "$tmp"
  removed="$(sqlite3 "$tmp" "$cleanup SELECT total_changes();")"
  if [ "$removed" -gt 0 ]; then
    # VACUUM rewrites the file without the freed pages, so the deleted details are really gone.
    sqlite3 "$tmp" VACUUM
    [ "$(sqlite3 "$tmp" 'PRAGMA integrity_check;')" = ok ]
    gzip -c "$tmp" > "$gz.new"
    touch -r "$gz" "$gz.new" # keep its date, so it still expires on time
    mv "$gz.new" "$gz"
    echo "Removed $removed applicant record(s) past their deletion limit from $(basename "$gz")"
  fi
  rm -f "$tmp"
done
