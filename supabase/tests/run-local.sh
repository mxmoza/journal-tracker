#!/usr/bin/env bash
# Applique la migration sur un Postgres local jetable et lance les tests RLS.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
PGBIN="${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
DATA="$(mktemp -d)"
SOCK="$(mktemp -d)"
PORT="${PGPORT:-54329}"
cleanup() { "$PGBIN/pg_ctl" -D "$DATA" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$DATA" "$SOCK"; }
trap cleanup EXIT
"$PGBIN/initdb" -D "$DATA" -U postgres --auth=trust >/dev/null
"$PGBIN/pg_ctl" -D "$DATA" -o "-k $SOCK -p $PORT -c listen_addresses=''" -l "$DATA/log" -w start >/dev/null
PSQL=(psql -h "$SOCK" -p "$PORT" -U postgres -v ON_ERROR_STOP=1 -q)
"${PSQL[@]}" -d postgres -c 'create database lifeos_test'
"${PSQL[@]}" -d lifeos_test -f "$ROOT/supabase/tests/auth_stub.sql"
for f in "$ROOT"/supabase/migrations/*.sql; do
  echo "Migration : $(basename "$f")"
  "${PSQL[@]}" -d lifeos_test -f "$f"
done
for t in "$ROOT"/supabase/tests/*_test.sql; do
  echo "Tests : $(basename "$t")"
  "${PSQL[@]}" -d lifeos_test -f "$t"
done
