#!/usr/bin/env bash
# Runs the migrations and the scenario test on a throwaway plain PostgreSQL 15+ database.
# Usage: PGHOST=localhost PGPORT=5432 PGUSER=postgres supabase/tests/run.sh   (standard libpq variables)
set -euo pipefail
cd "$(dirname "$0")/.."
DB=shuttle_test_$$
psql -d postgres -q -c "create database $DB"
trap 'psql -d postgres -q -c "drop database $DB with (force)"' EXIT
P=(psql -d "$DB" -v ON_ERROR_STOP=1 -q)
"${P[@]}" -f tests/stubs.sql
for f in migrations/*.sql; do
  sed -e '/^create extension if not exists \(pg_cron\|pg_net\|pgcrypto\);/d' "$f" |
    PGOPTIONS="-c search_path=public,extensions" "${P[@]}" -f - >/dev/null
done
"${P[@]}" -c "grant all on all tables in schema public to authenticated; grant all on all sequences in schema public to authenticated;"
"${P[@]}" -f tests/scenario.sql
