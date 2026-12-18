#!/usr/bin/env bash
set -euo pipefail
umask 077

here=$(cd -- "$(dirname -- "$0")" && pwd)
repo=$(git -C "$here" rev-parse --show-toplevel)
config="$HOME/.config/chernobog-foundry"
library="$HOME/.local/lib/chernobog-foundry"
state="$HOME/.local/state/chernobog-foundry"
units="$HOME/.config/systemd/user"

[[ $EUID -ne 0 ]] || { echo "Run as Nitro's existing OTA service owner." >&2; exit 1; }
for executable in git python3 systemctl loginctl curl flock; do command -v "$executable" >/dev/null; done
[[ $(git -C "$repo" status --porcelain --untracked-files=normal) == "" ]]
install -d -m 700 "$config" "$library" "$state"
mkdir -p "$units"
systemctl --user show-environment >/dev/null
if [[ $(loginctl show-user "$USER" -p Linger --value) != yes ]]; then
  loginctl enable-linger "$USER"
fi
[[ $(loginctl show-user "$USER" -p Linger --value) == yes ]]

# Prevent replacing the installed helpers while they could be publishing.
exec 9>"$state/foundry.lock"
flock -n 9 || { echo "Foundry is running. Wait for the release job to finish before upgrading." >&2; exit 1; }
for script in build-nitro-release.sh promote-nitro-ota.sh; do
  install -m 700 "$repo/mobile/android-companion/scripts/$script" "$library/$script"
done
install -m 700 "$here/foundry.py" "$library/foundry.py"
install -m 644 "$here/chernobog-mobile-foundry."{service,timer} "$units/"
flock -u 9
python3 "$library/foundry.py" configure "$config/config.json" "$state"
python3 "$library/foundry.py" initialize "$config/config.json" "$state"
systemctl --user daemon-reload
systemctl --user enable --now chernobog-mobile-foundry.timer
systemctl --user list-timers chernobog-mobile-foundry.timer --no-pager
