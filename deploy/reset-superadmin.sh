#!/usr/bin/env bash
# Sets a new password for a superadmin, e.g. when it's forgotten. Run as root:
#   sudo bash /opt/credcap/deploy/reset-superadmin.sh
set -euo pipefail
[ "$(id -u)" -eq 0 ] || { echo "Run with sudo."; exit 1; }
cd /opt/credcap
run() { runuser -u credcap -- env HOME=/home/credcap "$@"; }

echo "Superadmins:"
run npx tsx --env-file=.env scripts/reset-superadmin.ts --list
read -rp "Superadmin ID to reset: " ID
read -rsp "New password (at least 12 characters): " PASSWORD; echo
read -rsp "Same password again: " AGAIN; echo
[ "$PASSWORD" = "$AGAIN" ] || { echo "The passwords don't match. Nothing was changed."; exit 1; }

# On standard input, so the password never appears in the process list.
printf '%s' "$PASSWORD" | run npx tsx --env-file=.env scripts/reset-superadmin.ts "$ID"
