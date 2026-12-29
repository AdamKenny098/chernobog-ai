# Nitro Observatory collector acceptance

The isolated runtime receipt for 0dacf8362658ac6387803b5a2195233b2e7bb214 passed all seven tests; transient services stopped and live gateway/OTA unchanged. Run the following only if the owner approves installation of the reviewed system units, manager reload, temporary one-shot collector execution, the exact reviewed NVMe read-only DeviceAllow, and a temporary deny-all management socket. No other device grants or management policy entries are permitted.

```bash
(
  set -euo pipefail
  umask 077
  cd "$HOME/observatory-audit.Ilwl9N/source"
  git fetch --no-tags origin refs/heads/infrastructure/observatory-backend-rollout
  stage=975278a5cf75ea59b3e1fd9b318d642a8e4fde02
  digest=fba2e2b823260d110f3c6ba549a918789f6561981a6ca024022b2c1805ad0980
  git merge-base --is-ancestor "$stage" FETCH_HEAD
  work=$(mktemp -d "$HOME/observatory-collectors.XXXXXXXX")
  git show "$stage:deploy/observatory/accept_nitro_collectors.py" > "$work/collectors.py"
  printf '%s  %s\n' "$digest" "$work/collectors.py" | sha256sum -c
  python3 "$work/collectors.py" self-test
  root_script=$(sudo mktemp /run/observatory-collectors.XXXXXXXX)
  sudo install -o root -g root -m 0600 "$work/collectors.py" "$root_script"
  printf '%s  %s\n' "$digest" "$root_script" | sudo sha256sum -c
  sudo /usr/bin/python3 -I "$root_script" accept
)
```

The pinned utility revalidates the private preparation/runtime receipts, helper hashes, exact committed unit blobs, deny-all policy and absence of unexpected active/enabled units. It installs new reviewed unit files and the exact NVMe configuration, reloads systemd without restarting the existing gateway, executes each read-only collector once, verifies fresh bounded status receipts and tests the broker with zero grants including wrong peer UID. It stops the units afterwards and enables no timer/socket. It does not expose raw receipts or change production gateway flags. It retains a root-private result report, including unavailable or blocked outcomes; do not broaden privilege if a test fails. The actual S26 paired gateway check, harmless positive management grant fixture under separate approval, backup coverage and scoped restore, and approved backend cutover/OTA remain outstanding.

Static syntax, static self-test and broker client snippet syntax checked locally; actual units must execute on Nitro. No claim of working collector execution until the receipt returns.
