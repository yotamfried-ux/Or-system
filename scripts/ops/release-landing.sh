#!/bin/bash
# Publishes the approved landing CMS file as a new live version, only if the live
# version differs (idempotent). Operator connection only; never resets data.
set -euo pipefail
: "${DB_URL:?DB_URL required}"
FILE="${1:-src/content/landing-cms-2026-12-12.json}"
node -e 'JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"))' "$FILE"
psql -X -v ON_ERROR_STOP=1 -At "$DB_URL" -v content="$(cat "$FILE")" -v rid="$(node -e 'console.log(crypto.randomUUID())')" \
  <<< "select or_private.release_landing(:'content'::jsonb, :'rid'::uuid);"
