#!/usr/bin/env bash
# Clone production to a disposable instance at a chosen moment, compare it with
# the source, then delete it. Reads the source only. Prints no row data.
set -euo pipefail
set +x
umask 077
: "${GCP_PROJECT:?}" "${CLOUDSQL_INSTANCE:?}" "${GITHUB_RUN_ID:?}" "${GITHUB_RUN_ATTEMPT:?}" "${PROXY:?}"
[[ "$GITHUB_RUN_ID$GITHUB_RUN_ATTEMPT" =~ ^[0-9]+$ ]]
source_name="${CLOUDSQL_INSTANCE##*:}"
drill="or-drill-$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT"
region="$(cut -d: -f2 <<<"$CLOUDSQL_INSTANCE")"
work="$(mktemp -d)"
created=0
pids=()
cleanup() {
  local status=$?
  trap - EXIT
  for pid in "${pids[@]}"; do kill "$pid" 2>/dev/null || true; done
  rm -rf "$work"
  if [[ "$created" == 1 ]]; then
    # A fresh clone may still be busy (HTTP 409): retry until protection is off and the delete is accepted.
    for _ in $(seq 1 15); do
      gcloud sql instances patch "$drill" --project="$GCP_PROJECT" --no-deletion-protection --quiet >/dev/null 2>&1 || { sleep 20; continue; }
      gcloud sql instances delete "$drill" --project="$GCP_PROJECT" --quiet >/dev/null 2>&1 && break
      sleep 20
    done
    if ! left="$(gcloud sql instances list --project="$GCP_PROJECT" --filter="name=$drill" --format='value(name)')" || [[ -n "$left" ]]; then
      echo "::error::Disposable instance $drill may still exist and cost money. Delete it now."
      status=1
    else
      echo "Disposable instance deleted."
    fi
  fi
  exit "$status"
}
trap cleanup EXIT

pitr="$(gcloud sql instances describe "$source_name" --project="$GCP_PROJECT" \
  --format='value(settings.backupConfiguration.pointInTimeRecoveryEnabled)')"
[[ "$pitr" == True ]] || { echo "Point-in-time recovery is off. Run enable-pitr first." >&2; exit 1; }

# An identity that may clone but not delete would leave a paid copy of client data behind.
need='["cloudsql.instances.clone","cloudsql.instances.connect","cloudsql.instances.delete","cloudsql.instances.get","cloudsql.instances.list","cloudsql.instances.update"]'
granted="$(gcloud auth print-access-token --quiet | sed 's/^/Authorization: Bearer /' |
  curl --connect-timeout 5 --max-time 20 -fsS -X POST -H @- -H 'Content-Type: application/json' \
    --data "{\"permissions\":$need}" "https://cloudresourcemanager.googleapis.com/v1/projects/$GCP_PROJECT:testIamPermissions")" ||
  { echo "Could not check the permissions for the drill. Nothing was created." >&2; exit 1; }
missing="$(jq -r --argjson need "$need" '$need-(.permissions // []) | join(", ")' <<<"$granted")"
[[ -z "$missing" ]] || { echo "Missing permissions: $missing. Nothing was created." >&2; exit 1; }

admin="$(gcloud secrets versions access latest --secret=OR_SYSTEM_ADMIN_URL --project="$GCP_PROJECT")"
base="${admin%%\?*}"
connect() { # instance port
  "$PROXY" "$1" --port "$2" >/dev/null 2>&1 &
  pids+=("$!")
  for _ in $(seq 1 60); do pg_isready -q -h 127.0.0.1 -p "$2" && return 0; sleep 1; done
  echo "No connection through the proxy" >&2
  return 1
}
counts() { psql -XqAt -v ON_ERROR_STOP=1 "$base?host=127.0.0.1&port=$1" -f "$(dirname "$0")/table-counts.sql"; }

connect "$CLOUDSQL_INSTANCE" 5432
counts 5432 > "$work/before"
sleep 2
moment="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
sleep 2
counts 5432 > "$work/after"
echo "Recovery target $moment"
# Transaction logs are archived every few minutes.
sleep "${LOG_WAIT_SECONDS:-420}"

start=$SECONDS
created=1
gcloud sql instances clone "$source_name" "$drill" --project="$GCP_PROJECT" --point-in-time="$moment" --async --quiet >/dev/null
for _ in $(seq 1 120); do
  state="$(gcloud sql instances describe "$drill" --project="$GCP_PROJECT" --format='value(state)' 2>/dev/null || true)"
  [[ "$state" == RUNNABLE ]] && break
  [[ "$state" == FAILED ]] && { echo "Clone failed" >&2; exit 1; }
  sleep 15
done
[[ "$state" == RUNNABLE ]] || { echo "Clone was not ready in 30 minutes" >&2; exit 1; }
ready=$((SECONDS-start))
connect "$GCP_PROJECT:$region:$drill" 5433
counts 5433 > "$work/restored"
test -s "$work/restored"
# Tables written between the two source reads are ambiguous; every other table must match exactly.
python3 - "$work" <<'P'
import sys
read=lambda n:dict(l.rstrip("\n").split("|") for l in open(f"{sys.argv[1]}/{n}"))
before,after,restored=read("before"),read("after"),read("restored")
if not before or before.keys()!=restored.keys():
    sys.exit("Restored tables differ from the source")
moving={t for t in before if before[t]!=after.get(t)}
bad=[t for t in before if t not in moving and before[t]!=restored[t]]
if bad:
    sys.exit("Row counts differ in: "+", ".join(sorted(bad)))
if len(moving)>5:
    sys.exit("Too much concurrent traffic for a reliable comparison")
print(f"{len(before)-len(moving)} tables matched exactly, {len(moving)} changed during the reading")
P
invalid="$(psql -XqAt -v ON_ERROR_STOP=1 "$base?host=127.0.0.1&port=5433" -c 'select count(*) from pg_index where not indisvalid or not indisready')"
[[ "$invalid" == 0 ]] || { echo "Invalid indexes after restore" >&2; exit 1; }
echo "Restore to $moment verified. New instance ready after $ready seconds." | tee -a "${GITHUB_STEP_SUMMARY:-/dev/null}"
