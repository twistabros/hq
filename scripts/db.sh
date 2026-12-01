#!/usr/bin/env bash
# Run a SQL file (or stdin) against the Supabase project via the Management API.
# usage: scripts/db.sh supabase/migrations/0001_schema.sql   |   echo "select 1" | scripts/db.sh -
set -euo pipefail
REF="${SUPABASE_PROJECT_REF:-mkejtwqlgfuwthxedjoj}"
if [ "${1:-}" = "-" ]; then SQL=$(cat); else SQL=$(cat "$1"); fi
python3 -c 'import json,sys; print(json.dumps({"query": sys.stdin.read()}))' <<<"$SQL" > /tmp/_q.json
curl -sS --max-time 120 -X POST "https://api.supabase.com/v1/projects/$REF/database/query" \
  -H "Authorization: Bearer ${SUPABASE_PAT:-proxy-injected}" -H "Content-Type: application/json" --data @/tmp/_q.json
echo
