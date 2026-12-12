#!/bin/bash
set -euo pipefail
node --input-type=module -e 'import {isolatedDatabase} from "./scripts/verify/guard.mjs"; isolatedDatabase()'
# pg_prove uses libpq. This cluster is disposable and only accepts local clients.
pg_prove --host 127.0.0.1 --port "$PGPORT" --username postgres --dbname or_verify supabase/tests/database/*.sql
