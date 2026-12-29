# Restricted Observatory 3.4.0 publication — 2026-12-29

Owner accepted three explicitly documented limitations and authorized restricted 3.4.0 publication after controlled backend cutover.

- [#15 — SMART unavailable with restricted collector](https://github.com/AdamKenny098/chernobog-ai/issues/15). Do not increase access.
- [#14 — backup coverage/recovery unverified](https://github.com/AdamKenny098/chernobog-ai/issues/14). Successful job monitoring is not recovery verification; no recovery badge.
- [#13 — individual management grants](https://github.com/AdamKenny098/chernobog-ai/issues/13). Deny-all remains in place and the management endpoint is disabled.

Candidate 0dacf8362658ac6387803b5a2195233b2e7bb214; Foundry development 8187769623 and staging 8188483508 passed; Android version code 20. Linux 17/17 and backend 44/44; isolated runtime seven checks; Docker inventory and live Trade Hall collector passed; exact temporary no-op management grant, audit and revocation passed; deny-all restored. SMART unavailable and Restic sample absent from exact latest snapshot, no comprehensive recovery claim.

## Approved restricted backend cutover

**Chernobog gateway will be interrupted briefly** while the explicit known application state directories are archived, compared and checksum-verified locally. The script refuses mismatched unit layout, candidate receipt, rights, state location, nested mounts or inadequate space. It adds an exact new systemd drop-in without changing the existing current symlink, original units, credentials or other application settings. It activates only master/read/write/large-transfer and metadata-journal flags, and read-only Docker/Trade Hall timers. Management and SMART remain off. It performs health and missing/invalid authentication checks, and rolls back its own drop-in and newly enabled timers if checks fail. It retains a root-private local rollback archive rather than restoring state automatically. A local compared archive is not full Restic backup/recovery verification.

```bash
(
  set -euo pipefail
  umask 077
  cd "$HOME/observatory-audit.Ilwl9N/source"
  git fetch --no-tags origin refs/heads/infrastructure/observatory-backend-rollout
  stage=205ceb96e65526e1bd48dc96459b774f7dd288c7
  digest=9bc391534c0aa3c2c8185f6b8a2907655f6bbcf6486f36ea2bb31bdd0a9cdce6
  git merge-base --is-ancestor "$stage" FETCH_HEAD
  work=$(mktemp -d "$HOME/observatory-cutover.XXXXXXXX")
  git show "$stage:deploy/observatory/cutover_nitro_restricted.py" > "$work/cutover.py"
  printf '%s  %s\n' "$digest" "$work/cutover.py" | sha256sum -c
  python3 "$work/cutover.py" self-test
  root_script=$(sudo mktemp /run/observatory-cutover.XXXXXXXX)
  sudo install -o root -g root -m 0600 "$work/cutover.py" "$root_script"
  printf '%s  %s\n' "$digest" "$root_script" | sudo sha256sum -c
  sudo /usr/bin/python3 -I "$root_script" cutover
)
```

On success verify the existing paired S26 can make a valid owner request using its normal diagnostics; do not extract tokens or revoke the S26. If that fails, use the exact root-owned script path from this command and the printed root-private receipt with `sudo /usr/bin/python3 -I /run/observatory-cutover.EXACT rollback /root/observatory-cutover-EXACT`. Stop on uncertainty; do not retry an uncertain state change. After valid owner verification, the separately approved production request through the existing owner-comment workflow is:

`/foundry production 0dacf8362658ac6387803b5a2195233b2e7bb214 3.4.0`

Do not publish if cutover or owner verification failed. Confirm the production receipt, then install via the wireless OTA process and physically verify the S26. Static syntax and self-test passed locally; actual state archive, systemd cutover, rollback and health checks must run on Nitro. No production modification or OTA is performed by committing this file.
