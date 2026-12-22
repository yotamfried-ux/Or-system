# Sourced helper. Cloud Run records the linux/amd64 manifest of an image index
# (BuildKit adds an attestation next to it), not the index digest that was built,
# scanned and deployed. Print the exact reference it must record.
platform_image() { # registry/repository@sha256:digest
  local reference="$1" digest="${1##*@}" name="${1%@*}" host path token manifest actual result status=0
  [[ "$reference" =~ ^[a-z0-9.-]+/[a-z0-9._/-]+@sha256:[0-9a-f]{64}$ ]] || { echo "Not an immutable image reference" >&2; return 1; }
  host="${name%%/*}" path="${name#*/}"
  token="$(gcloud auth print-access-token --quiet)" || return 1
  manifest="$(mktemp)" || return 1
  # The header goes through stdin, so the token never appears in a process list.
  printf 'Authorization: Bearer %s\n' "$token" |
    curl --connect-timeout 5 --max-time 20 -fsSL -H @- \
      -H 'Accept: application/vnd.oci.image.index.v1+json, application/vnd.docker.distribution.manifest.list.v2+json, application/vnd.oci.image.manifest.v1+json, application/vnd.docker.distribution.manifest.v2+json' \
      -o "$manifest" "https://$host/v2/$path/manifests/$digest" || status=$?
  if [[ "$status" != 0 ]]; then
    rm -f "$manifest"; echo "Could not read the image manifest from $host" >&2; return 1
  fi
  # The digest is the hash of these bytes, so a match proves this is the verified image.
  actual="sha256:$(sha256sum <"$manifest" | cut -d' ' -f1)"
  result="$(jq -er --arg own "$digest" '
    if has("manifests") then
      [.manifests[] | select(.platform.os=="linux" and .platform.architecture=="amd64") | .digest] |
      select(length==1) | .[0]
    else $own end | select(test("^sha256:[0-9a-f]{64}$"))' "$manifest")" || status=$?
  rm -f "$manifest"
  [[ "$actual" == "$digest" ]] || { echo "Image manifest does not match its digest" >&2; return 1; }
  [[ "$status" == 0 ]] || { echo "Expected exactly one linux/amd64 image" >&2; return 1; }
  echo "$name@$result"
}
