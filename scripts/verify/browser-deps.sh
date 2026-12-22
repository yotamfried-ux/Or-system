#!/usr/bin/env bash
# Install Playwright browsers and their system packages on a CI runner.
# Some runners get Ubuntu packages from the default mirror at about 100 KB/s, which used up the whole job twice
# (deployment 51151401018). A slow attempt is stopped and repeated from another mirror; finished downloads are kept.
#   browser-deps.sh chromium [webkit]
set -euo pipefail
(($#)) || { echo "Name at least one browser" >&2; exit 2; }
for browser in "$@"; do [[ "$browser" =~ ^(chromium|webkit)$ ]] || { echo "Unknown browser" >&2; exit 2; }; done
mirrors="${APT_MIRRORS:-/etc/apt/apt-mirrors.txt}"

packages() { # seconds, browsers...
  local limit="$1"; shift
  # Under sudo, so that the time limit also stops the package manager itself.
  sudo env "PATH=$PATH" timeout --kill-after=15 "$limit" npx playwright install-deps "$@"
}
if ! packages "${FIRST_LIMIT:-180}" "$@"; then
  echo "::warning::System packages did not install in time. Trying another mirror."
  sudo dpkg --configure -a
  if [[ -f "$mirrors" ]]; then sudo sed -i '/azure\.archive\.ubuntu\.com/d' "$mirrors"; fi
  [[ -s "$mirrors" ]] || echo "http://archive.ubuntu.com/ubuntu/" | sudo tee "$mirrors" >/dev/null
  packages "${SECOND_LIMIT:-420}" "$@"
fi
# Already cached browsers are left as they are.
npx playwright install "$@"
