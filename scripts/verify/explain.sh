#!/bin/bash
# Runs EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) hot-query verification inside the
# ephemeral PostgreSQL cluster created by scripts/verify/cluster.sh.
set -euo pipefail
: "${OR_EPHEMERAL:?OR_EPHEMERAL must be set by cluster.sh}"
: "${OR_REVIEW_DB_URL:?OR_REVIEW_DB_URL must be set by cluster.sh}"
node scripts/load/explain-hot-queries.mjs
