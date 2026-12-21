#!/usr/bin/env bash
# Render by default. Never create an email destination or contact an operator.
set -euo pipefail
case "${1:---preview}" in
  --preview) exec node "$(dirname "$0")/monitoring-policies.mjs" ;;
  --apply) ;;
  *) echo "Use --preview or --apply" >&2; exit 2 ;;
esac
: "${GCP_PROJECT:?Explicit target project required}"
[[ "${CHANNEL_ID:-}" == "projects/$GCP_PROJECT/notificationChannels/"* ]]
[[ "${SQL_DATABASE_ID:-}" == "$GCP_PROJECT:"* ]]
work="$(mktemp -d)"
trap 'rm -f "$work/plan" "$work/current"; rmdir "$work"' EXIT
node "$(dirname "$0")/monitoring-policies.mjs" > "$work/plan"
while IFS= read -r entry; do
  printf '%s\n' "$entry" > "$work/current"
  display="$(node -p 'JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")).displayName' "$work/current")"
  existing="$(gcloud monitoring policies list --project="$GCP_PROJECT" --filter="displayName='${display}'" --format='value(name)')"
  if [[ -n "$existing" ]];then
    printf 'Review existing policy for drift: %s\n' "$display"
    continue
  fi
  gcloud monitoring policies create --project="$GCP_PROJECT" --policy-from-file="$work/current" --quiet
done < "$work/plan"
