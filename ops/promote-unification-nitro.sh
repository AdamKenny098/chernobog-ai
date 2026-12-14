#!/usr/bin/env bash
# Production cutover. Run only after owner approval and isolated staging verification.
set -euo pipefail
umask 077

mode=${1:?Use promote or rollback}
receipt=${2:?Supply a new private receipt path for promotion or the existing receipt for rollback}
[[ $EUID -eq 0 && $receipt = /root/* && ! -L $receipt ]]
script=$(realpath -e -- "${BASH_SOURCE[0]}")
for trusted_path in "$script" "$(dirname "$script")"; do
  [[ $(stat -c '%u' "$trusted_path") = 0 ]]
  [[ $(find "$trusted_path" -maxdepth 0 -perm /022 -printf unsafe) != unsafe ]]
done
[[ $script = /usr/local/sbin/promote-unification-nitro.sh ]]
core=chernobog.service
village=chernobog-village.service
dropin_name=zzzzzzzzzzzzzzzzzzzzzzzz-unification.conf
core_dropin="/etc/systemd/system/$core.d/$dropin_name"
village_dropin="/etc/systemd/system/$village.d/$dropin_name"
exec 9>/run/lock/chernobog-unification.lock
flock -n 9

revert() {
  set +e
  rm -f -- "$core_dropin" "$village_dropin"
  systemctl daemon-reload || return 1
  systemctl restart "$village" "$core" || return 1
  systemctl is-active --quiet "$village" && systemctl is-active --quiet "$core"
}

if [[ $mode == rollback ]]; then
  test -f "$receipt/promotion-complete"
  cmp -s "$core_dropin" "$receipt/core.conf"
  cmp -s "$village_dropin" "$receipt/village.conf"
  revert
  exit
fi
[[ $mode == promote ]]

: "${CORE_STAGE:?Set the verified and built core checkout}"
: "${VILLAGE_STAGE:?Set the verified and built Village checkout}"
: "${CORE_SHA:?Set the reviewed core Git commit}"
: "${VILLAGE_SHA:?Set the reviewed Village Git commit}"
: "${CORE_ENV:?Set the new private systemd environment file for core}"
: "${VILLAGE_ENV:?Set the new private systemd environment file for Village}"
: "${CORE_DB:?Set the current paired-device/core SQLite path}"
: "${VILLAGE_LIFE_DB:?Set the current Life System SQLite path}"
core_stage=$(realpath -e -- "$CORE_STAGE")
village_stage=$(realpath -e -- "$VILLAGE_STAGE")
for path in "$core_stage" "$village_stage" "$CORE_ENV" "$VILLAGE_ENV" "$CORE_DB" "$VILLAGE_LIFE_DB"; do
  [[ $path =~ ^/[a-zA-Z0-9._/-]+$ ]]
done
for env in "$CORE_ENV" "$VILLAGE_ENV"; do
  [[ -f $env && ! -L $env && $(stat -c '%u:%a' "$env") = 0:600 ]]
done
[[ $CORE_SHA =~ ^[a-f0-9]{40}$ && $VILLAGE_SHA =~ ^[a-f0-9]{40}$ ]]
[[ $(git -c safe.directory="$core_stage" -C "$core_stage" rev-parse HEAD) = "$CORE_SHA" ]]
[[ $(git -c safe.directory="$village_stage" -C "$village_stage" rev-parse HEAD) = "$VILLAGE_SHA" ]]
[[ -z $(git -c safe.directory="$core_stage" -C "$core_stage" status --porcelain --untracked-files=no) ]]
[[ -z $(git -c safe.directory="$village_stage" -C "$village_stage" status --porcelain --untracked-files=no) ]]
for stage in "$core_stage" "$village_stage"; do test -s "$stage/.next/BUILD_ID"; done
[[ ! -e $core_dropin && ! -L $core_dropin && ! -e $village_dropin && ! -L $village_dropin ]]
systemctl is-active --quiet "$core"
systemctl is-active --quiet "$village"
[[ $(systemctl show "$core" -p User --value) = chernobog ]]
village_user=$(systemctl show "$village" -p User --value)
[[ -n $village_user && $village_user != root ]]
runuser -u chernobog -- test -r "$CORE_DB"
runuser -u "$village_user" -- test -r "$VILLAGE_LIFE_DB"
test -x /usr/bin/node
df -h /srv /root
mkdir -- "$receipt"
systemctl cat "$core" "$village" > "$receipt/previous-units.conf"
systemctl show "$core" "$village" -p WorkingDirectory > "$receipt/previous-working-directories"
python3 - "$receipt" "$CORE_DB" "$VILLAGE_LIFE_DB" <<'PY'
from pathlib import Path
import sqlite3, sys

directory, core, village = map(Path, sys.argv[1:])
for label, source in [("core", core), ("life", village)]:
    with sqlite3.connect(source.resolve().as_uri() + "?mode=ro", uri=True) as db:
        with sqlite3.connect(directory / (label + ".sqlite")) as saved:
            db.backup(saved)
            if saved.execute("PRAGMA quick_check").fetchone()[0] != "ok":
                raise RuntimeError(label + " backup failed integrity check")
PY

core_release="/srv/apps/chernobog/releases/unification-$CORE_SHA"
village_release="/srv/apps/chernobog-village/releases/unification-$VILLAGE_SHA"
install -d -m 755 /srv/apps/chernobog-village /srv/apps/chernobog-village/releases
install_release() {
  local stage=$1 release=$2 owner=$3 group=$4
  [[ ! -e $release && ! -L $release ]]
  install -d -m 750 -o "$owner" -g "$group" "$release"
  tar -C "$stage" --exclude=.git --exclude='.env*' -cf - . | tar -C "$release" -xf -
  chown -hR "$owner:$group" "$release"
  chmod 750 "$release"
  runuser -u "$owner" -- test -r "$release/.next/BUILD_ID"
  cmp -s "$stage/.next/BUILD_ID" "$release/.next/BUILD_ID"
}
install_release "$core_stage" "$core_release" chernobog chernobog
install_release "$village_stage" "$village_release" "$village_user" "$(id -gn "$village_user")"
printf '%s %s\n%s %s\n' "$CORE_SHA" "$core_release" "$VILLAGE_SHA" "$village_release" > "$receipt/releases"
install -m 600 "$CORE_ENV" "$receipt/core.env"
install -m 600 "$VILLAGE_ENV" "$receipt/village.env"
printf '\nCHERNOBOG_DATA_DIR=%s\n' "$(dirname "$CORE_DB")" >> "$receipt/core.env"
printf '\nVILLAGE_LIFE_DB=%s\n' "$VILLAGE_LIFE_DB" >> "$receipt/village.env"
cat > "$receipt/core.conf" <<UNIT
[Service]
WorkingDirectory=$core_release
EnvironmentFile=$receipt/core.env
ExecStart=
ExecStart=/usr/bin/node $core_release/node_modules/next/dist/bin/next start --hostname 0.0.0.0 --port 3000
UNIT
cat > "$receipt/village.conf" <<UNIT
[Service]
WorkingDirectory=$village_release
EnvironmentFile=$receipt/village.env
ExecStart=
ExecStart=/usr/bin/node $village_release/node_modules/next/dist/bin/next start --hostname 0.0.0.0 --port 3020
UNIT
trap 'status=$?; revert || printf "Automatic rollback failed; inspect both units immediately.\n" >&2; exit "$status"' ERR
install -D -m 644 "$receipt/village.conf" "$village_dropin"
install -D -m 644 "$receipt/core.conf" "$core_dropin"
systemctl daemon-reload
[[ $(systemctl show "$village" -p WorkingDirectory --value) = "$village_release" ]]
[[ $(systemctl show "$core" -p WorkingDirectory --value) = "$core_release" ]]
systemctl restart "$village"
curl --fail --silent --show-error --retry 20 --retry-delay 1 --retry-connrefused \
  --max-time 5 http://127.0.0.1:3020/api/life-system/health >/dev/null
systemctl restart "$core"
curl --fail --silent --show-error --retry 20 --retry-delay 1 --retry-connrefused \
  --max-time 5 http://127.0.0.1:3000/api/unification/v1/health
[[ $(curl -sS -o /dev/null -w '%{http_code}' http://127.0.0.1:3000/api/unification/v1/diagnostics) = 401 ]]
touch "$receipt/promotion-complete"
trap - ERR
printf '\nActivation receipt and SQLite backups (authenticated checks still pending): %s\n' "$receipt"
