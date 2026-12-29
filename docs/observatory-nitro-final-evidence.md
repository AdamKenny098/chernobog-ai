# Nitro final evidence probe

Collector acceptance: Docker inventory, Trade Hall backup status, and deny-all broker passed. The approved NVMe SMART device was unavailable inside the restricted unit; retain the unavailable status, do not broaden device access. No timers/socket permanently activated.

Run only after explicitly approving the single harmless no-op fixture start grant. The tool temporarily gives only a randomly named disposable systemd unit running /usr/bin/true the exact start action, verifies denial of its ungranted restart and absence of any real gateway grant, verifies the requested and succeeded audit records, restores the exact deny-all policy, and removes only its verified disposable unit. It starts/stops the reviewed socket temporarily; no production targets, gateway changes, timers or OTA. If interrupted and cleanup uncertain, inspect the fixture/socket and restore the original deny-all policy before any further operation.

The Restic probe does not source or execute the backup script. It only attempts read-only local repository queries when unique, literal absolute local repository and root-private password-file assignments exist. It will not guess, expand shell variables, print credential values, or assume remote providers. If the exact latest snapshot contains the public static active-release package.json, a narrowly scoped scratch restore compares its SHA-256 to the local public file. A successful sample does not establish full dataset backup coverage or recovery; the recovery badge remains unauthorized. Snapshot identity and scratch location stay in the private evidence receipt. If configuration differs, stop and establish the operator-approved query invocation.

```bash
(
  set -euo pipefail
  umask 077
  cd "$HOME/observatory-audit.Ilwl9N/source"
  git fetch --no-tags origin refs/heads/infrastructure/observatory-backend-rollout
  stage=4e49daa240c60ccb5089202190790660218b5f4a
  digest=61722ba609cf3f03294e929a3e5a883ac597e54ea14dc272bbc6ebd63aee9d3d
  git merge-base --is-ancestor "$stage" FETCH_HEAD
  work=$(mktemp -d "$HOME/observatory-evidence.XXXXXXXX")
  git show "$stage:deploy/observatory/accept_nitro_final_evidence.py" > "$work/evidence.py"
  printf '%s  %s\n' "$digest" "$work/evidence.py" | sha256sum -c
  python3 "$work/evidence.py" self-test
  root_script=$(sudo mktemp /run/observatory-evidence.XXXXXXXX)
  sudo install -o root -g root -m 0600 "$work/evidence.py" "$root_script"
  printf '%s  %s\n' "$digest" "$root_script" | sudo sha256sum -c
  sudo /usr/bin/python3 -I "$root_script" accept
)
```

Local syntax and static parser checks passed. Nitro live execution, full dataset membership/recovery, actual S26 paired gateway verification and separate explicit cutover approval remain outstanding.
