#!/usr/bin/env bash
# Copies the database safely while the app runs, and keeps 14 days of copies.
# Backups never keep applicant details of organizations with auto-delete on: they're removed from
# today's copy and from older copies (e.g. ones made before auto-delete was turned on).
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

# update.sh backs up before it adds new columns, so the feature may not exist yet.
has_feature="$(sqlite3 "$db" "SELECT COUNT(*) FROM pragma_table_info('Organization') WHERE name = 'autoDeleteApplicants';")"
[ "$has_feature" = 1 ] || exit 0
# quote() makes each ID a safe SQL string.
orgs="$(sqlite3 "$db" "SELECT quote(id) FROM Organization WHERE autoDeleteApplicants = 1;" | paste -sd, -)"
[ -n "$orgs" ] || exit 0
for gz in "$dir"/credcap-*.db.gz; do
  tmp="${gz%.gz}.tmp"
  gunzip -c "$gz" > "$tmp"
  removed="$(sqlite3 "$tmp" "DELETE FROM EligibilityCheck WHERE programId IN (SELECT id FROM Program WHERE organizationId IN ($orgs)); SELECT changes();")"
  if [ "$removed" -gt 0 ]; then
    # VACUUM rewrites the file without the freed pages, so the deleted details are really gone.
    sqlite3 "$tmp" VACUUM
    [ "$(sqlite3 "$tmp" 'PRAGMA integrity_check;')" = ok ]
    gzip -c "$tmp" > "$gz.new"
    touch -r "$gz" "$gz.new" # keep its date, so it still expires on time
    mv "$gz.new" "$gz"
    echo "Removed $removed auto-delete applicant record(s) from $(basename "$gz")"
  fi
  rm -f "$tmp"
done
