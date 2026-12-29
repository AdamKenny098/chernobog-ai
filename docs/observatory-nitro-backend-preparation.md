# Observatory 3.4.0 backend preparation on Nitro

Candidate: `0dacf8362658ac6387803b5a2195233b2e7bb214`. Foundry development request 8187769623 and staging request 8188483508 passed; Android version code 20. Prior candidate Linux 17/17 and Node 44/44; bundle 20/20; four dedicated directories provisioned. The mobile candidate and Foundry source are not modified by this infrastructure branch.

## Run once on Nitro as the existing owner

The preparation tool is pinned to commit `f7ceda14297ccef000f7b3e68f93ad6a0430e09f` and the SHA-256 below. The audited candidate checkout must still point to the exact candidate (not the preparation branch). It will run the backend build in that checkout using the existing locked dependencies and isolated build-state script. The sudo phase uses a separately copied and checksum-verified root-owned temporary tool, stages only exact candidate Git blobs, and refuses changed existing files. It does not activate any service.

```bash
(
  set -euo pipefail
  umask 077
  cd "$HOME/observatory-audit.Ilwl9N/source"
  test "$(git rev-parse HEAD)" = 0dacf8362658ac6387803b5a2195233b2e7bb214
  git fetch --no-tags origin refs/heads/infrastructure/observatory-backend-rollout
  git merge-base --is-ancestor f7ceda14297ccef000f7b3e68f93ad6a0430e09f FETCH_HEAD
  work=$(mktemp -d "$HOME/observatory-prep.XXXXXXXX")
  git show f7ceda14297ccef000f7b3e68f93ad6a0430e09f:deploy/observatory/prepare_nitro_backend.py > "$work/prepare.py"
  printf '%s  %s\n' 833c3e52f693c9cb65565dcf89c5707e28c6c619b28db6626370993ef7e05dd4 "$work/prepare.py" | sha256sum -c
  python3 "$work/prepare.py" self-test
  python3 "$work/prepare.py" build
  root_script=$(sudo mktemp /run/observatory-rollout.XXXXXXXX)
  sudo install -o root -g root -m 0600 "$work/prepare.py" "$root_script"
  printf '%s  %s\n' 833c3e52f693c9cb65565dcf89c5707e28c6c619b28db6626370993ef7e05dd4 "$root_script" | sudo sha256sum -c
  sudo /usr/bin/python3 -I "$root_script" stage
)
```

The Linux self-test checks create, matching preexisting bytes, collision refusal, and symlink refusal using disposable fixtures. If any command fails, stop and retain the output and private report; no guessing or destructive cleanup. An incomplete preparation can be resumed only after verifying all existing paths and files match; do not retry an uncertain mutation blindly.

## What preparation installs and stages

- Existing/new dedicated data and state directories are validated for exact ownership and permissions, trusted ancestry, no POSIX ACLs, no overlapping configured container mounts.
- Eight reviewed helpers at `/opt/chernobog-observatory`, root-owned and non-writable to others.
- Explicit empty management policy at `/etc/chernobog-observatory/manageable-services.json` (0600) and private management state directory. Never grant a live service/container merely for testing.
- Proposed units and both reviewed drop-ins are saved in a private preparation receipt rather than `/etc/systemd/system`. Unit verification runs against the staged files, with full diagnostic output kept locally.
- Reports the existing gateway's restricted properties, existing release symlink status and effective namespace probes of the two dedicated directories. Does not read the environment or print tokens, backup data, signing data or raw live commands.
- The backend build remains in the isolated audit checkout. It is not a trusted deployed release. No active service is restarted, no systemd reload, no privileged collector activated, no flag enabled, no OTA published.

## Cutover and rollback boundaries

All remaining gates from [final remediation acceptance](observatory-remediation-acceptance.md) still apply. The private preparation report informs the exact live release promotion path; do not improvise a replacement service or copy a mutable checkout into production. An approved isolated runtime, device authorization and disposable revocation, controlled Files/management tests, bounded collector activation, backup snapshot membership and scratch recovery remain outstanding. A trusted release promotion/rollback helper must preserve the actual existing configuration and state, keep feature flags disabled by default and perform health checks before separately approving feature activation. Do not issue `/foundry production` as part of this preparation.

No rollback of the running gateway is required for this preparation because it is not changed. Retain the provisioned directories, reviewed helper bytes and private receipts for follow-up review. Never recursively delete or change permissions of existing data. If a target is already present and differs, the tool stops; inspect rather than overwriting. Unit files are staged but not installed, enabled or started.

## Verification

Syntax and platform-independent self-test checked locally. POSIX installation semantics, namespace probe, actual Next.js build and unit validation must execute on Nitro. A successful preparation is not proof of a functioning deployed backend or recovery.
