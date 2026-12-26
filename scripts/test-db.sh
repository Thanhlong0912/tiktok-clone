#!/usr/bin/env bash
# Applies every migration, in order, to an empty Postgres, applies the newest
# ones a second time (they claim to be safe to re-run), then runs the checks in
# supabase/tests.
#
#   npm run test:db                         a throwaway server, if initdb is installed
#   TEST_DATABASE_URL=... npm run test:db   an EMPTY database you provide
set -euo pipefail
export LC_ALL=C  # initdb refuses to start under some shell locales
cd "$(dirname "$0")/.."

if [ -z "${TEST_DATABASE_URL:-}" ]; then
  tmp=$(mktemp -d "${TMPDIR:-/tmp}/tt-db.XXXXXX")
  trap 'pg_ctl -D "$tmp/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$tmp"' EXIT
  initdb -D "$tmp/data" -U postgres --auth=trust -E UTF8 --locale=C >/dev/null
  # A socket in the temporary folder: no port to collide with, nothing listening.
  mkdir "$tmp/s"
  pg_ctl -D "$tmp/data" -o "-c listen_addresses='' -c fsync=off -k '$tmp/s'" -l "$tmp/log" -w start >/dev/null
  export PGHOST="$tmp/s" PGUSER=postgres PGDATABASE=postgres
  target=postgres
else
  target=$TEST_DATABASE_URL
fi

run() { PGOPTIONS='-c client_min_messages=error' psql -X -q -v ON_ERROR_STOP=1 -1 -f "$1" "$target" >/dev/null; }

run supabase/tests/supabase_stub.sql
for file in supabase/migrations/*.sql; do run "$file"; done
for file in supabase/migrations/001[6-9]*.sql supabase/migrations/00[2-9]*.sql; do run "$file"; done
for file in supabase/tests/*.test.sql; do psql -X -q -A -t -v ON_ERROR_STOP=1 -f "$file" "$target" | tail -1; done
