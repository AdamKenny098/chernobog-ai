# Operation Observatory — final remediation and Nitro acceptance

Target 3.4.0, budget €0. No production deployment, publication, service restart, new privileged capabilities or source-branch promotion authorized by this document. The owner supplied a clean Nitro pass for 5dab504673f60d7f529135c15db51094d32dcc09 (Linux 13/13, Node 43/43; Python 3.14.4, Node 22.22.1). Prior gateway missing/invalid 401 on ports 3000/3192; 3196 unrelated 404. Gateway UID/GID 999/981, no capabilities, NNP and original systemd protections. These checks need not be repeated unless configuration/code invalidates their evidence.

## 1. Run the new candidate checks in the isolated audit checkout

Use the exact new reviewed commit SHA from the development handoff. Do not change the active application checkout. No sudo, production writes, or signing required. Use the already-tested locked dependencies/native SQLite setup in the audit checkout only.

```bash
(
  set -euo pipefail
  expected=REPLACE_WITH_EXACT_REVIEWED_SHA
  [[ "$expected" =~ ^[0-9a-f]{40}$ ]]
  test "$(id -u)" -ne 0
  test "$(git rev-parse HEAD)" = "$expected"
  test -z "$(git status --porcelain --untracked-files=no)"
  printf 'Reviewed commit %s\n' "$expected"
  (umask 0002; PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s deploy/observatory -p 'test_*.py' -v)
  node --test lib/observatory/*.test.mjs tests/unification.test.mjs
  PYTHONDONTWRITEBYTECODE=1 python3 deploy/observatory/prepare_install_review.py
  printf '\n--- Foundry source only ---\n'
  branch=$(python3 - <<'PY'
import json, pathlib, re
p = pathlib.Path.home() / ".config/chernobog-foundry/config.json"
with p.open() as f:
    b = json.load(f).get("source_branch")
if not isinstance(b, str) or not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_./-]{0,159}", b):
    raise SystemExit("BLOCKED: invalid source branch")
print(b)
PY
  )
  git check-ref-format "refs/heads/$branch"
  printf 'Configured Foundry source: %s\n' "$branch"
  # Confirm origin is the intended public repository locally before fetching.
  git fetch --no-tags origin "refs/heads/$branch:refs/remotes/origin/$branch"
  if git merge-base --is-ancestor "$expected" "refs/remotes/origin/$branch"; then
    echo 'PASS: Foundry source contains exact reviewed commit'
  else
    echo 'BLOCKED: review source branch reconciliation before any Foundry request'
  fi
)
```

Expected 17 Python tests with zero skips, 44 Node entries. The generated private review bundle contains exact helpers/unit source, non-installing examples and SHA-256 manifest. It performs no installation. Inspect reviewed source and use `systemd-analyze verify` on the proposed unit files; missing installed /opt helpers or hardware in an uninstalled staging environment must be reported as blockers, not repaired automatically. No service is started by the review bundle.

## 2. Remaining host identity, pairing and root prerequisites (read-only)

- Confirm actual paired S26 gateway using its normal diagnostics; record successful owner request (no token extraction), then pair and revoke a disposable device and verify subsequent access is rejected. Do not revoke S26. Prior missing/invalid credential tests are retained, not repeated.
- Nitro's File Browser can write /srv/storage; never use the retired /srv/storage/observatory root. New candidate /srv/chernobog-observatory and /var/lib/chernobog-observatory-state were absent before remediation. The candidate must remain private, outside other mounts/containers and sensitive state. Inspect only metadata:

```bash
(
  printf '\n--- dedicated root prerequisites ---\n'
  for p in /srv /srv/chernobog-observatory /var/lib /var/lib/chernobog-observatory-state /opt/chernobog-observatory /var/lib/chernobog-observatory; do
    if sudo test -e "$p"; then
      sudo stat -c '%F mode=%a uid=%u gid=%g %n' -- "$p"
      findmnt -T "$p" -n -o TARGET,FSTYPE
    else
      printf '%s: absent (not provisioned)\n' "$p"
    fi
  done
  systemctl show chernobog.service -p ReadWritePaths -p ReadOnlyPaths -p ProtectHome -p ProtectSystem -p NoNewPrivileges
  printf '\n--- SMART measured device only ---\n'
  sudo test -b /dev/nvme0n1 && echo 'NVMe node present' || echo 'NVMe node absent'
)
```

This does not prove a running gateway can access the new root. Only after separately approved staging/backend installation perform effective namespace checks with actual gateway process uid/gid/groups as in the historical audit procedure (substitute the NEW root). Check that /srv parent is root-owned non-writable, dedicated root and state are 0700 UID 999/GID 981 (reconfirm names/IDs before provisioning), no ACL grants, no symlinks, no external process or container sharing the root or ancestry. Keep File Browser, existing mounts, network and all service protections unchanged. If a candidate path already exists, stop and inspect; never recursively chown, chmod or move data. Protected roots are never accessible via Files even when OS-readable.

## 3. Backup coverage and recovery (operator-reviewed evidence)

Confirmed: homelab and Trade Hall jobs succeeded. Homelab uses /usr/local/sbin/homelab-backup.sh and Restic credentials through existing local logic; no environment file reported. Trade Hall current unit chernobog-trade-hall-backup.service, working directory /home/omen/chernobog-trade-hall. Its backup method has not been confirmed. Never dump either script, environment, database, repository URL, passwords, signing data or raw backup output into chat, repo or receipts.

1. Locally review the actual backup scope, exclusions and credential invocation method. Use only its existing approved **read-only Restic access mechanism**, without running the live backup script, sourcing it, printing credentials, or guessing passwords. If no safe query mechanism is available, mark coverage BLOCKED and review with the owner.
2. Use that method locally to obtain the exact full snapshot ID and time (`restic snapshots --json`, kept private), then an exact snapshot listing (`restic ls --json FULL_SNAPSHOT_ID`). Do not paste raw names or config. Build a private expected-file mapping of actual dataset inventory including core, Village, Overseer, Phone, Trade Hall where applicable, Foundry counter/receipts/manifests, newly dedicated managed Files and Observatory state where intended. Review all exclusions and completeness; a directory name or one file is not proof of entire dataset coverage. Mapping schema: `{"snapshotId":"<64 lowercase hex>","datasets":{"core-state":["/approved/exact/expected-file"]}}`. Placeholder only, not a claimed Nitro path. Use mode 0600; never commit mapping.
3. Pipe the approved listing **locally** to `python3 deploy/observatory/restic_membership.py /private/path/to/mapping.json`. Use shell pipefail so incomplete/failed Restic listing is not accepted. The tool requires the matching snapshot header and exact expected-file nodes; emits only counts and dataset labels. If output format differs or scan cap reached, fail closed; manually review the exact version rather than assuming membership. Record actual complete dataset coverage, not sample counts.
4. Isolated restoration: confirm known approved nonsecret test file(s), exact snapshot, scratch destination with sufficient space, archive path/link safety and expected checksum/records captured independently. Using the existing approved credential mechanism, run a scoped Restic restore of that snapshot and specific approved file(s) into a newly created mode-0700 scratch directory, never a live path. Verify restored checksums and expected records without starting any services. Record exact snapshot, backup execution timestamp, verified time, dataset(s), checksum match, evidence ID; if failed or uncertain record BLOCKED. No claim that unrelated datasets were recoverable. For Trade Hall, identify actual backup tool/artifact first; validate its artifact SHA-256, expected membership and isolated restore using its documented method. Do not assume it uses Restic.
5. The manual v2 receipt tool validates a redacted **reviewed** evidence manifest; it does not prove the backup itself. Validate using `python3 deploy/observatory/backup_evidence.py --validate < /private/path/to/reviewed-evidence.json`. No publication in initial verification. The JSON must use version 2, UTC timestamps, a jobs array (homelab-backup and/or trade-hall-backup), exact full snapshot or verified artifact identity, lastRun, nextRun (or null), outcome success, snapshotAt, coverage dataset labels, coverageEvidence with exact snapshotId, evidenceId, method verified_membership, and datasets. recovery is null until verified, otherwise exact snapshotId, backupRunAt, verifiedAt, evidenceId, isolated=true, checksumMatched=true, result=passed and complete verified datasets. Schema rejects unknown fields. Only once explicitly reviewed and approved, the installed root-owned helper may publish it via --publish; never fabricate membership or restore evidence. Legacy version 1 cannot establish recovery.

## 4. Review-only installation and rollback plan (not authorized to execute now)

Use a separate approved staging environment first, or document why unavailable; no activation in production during this session. The prepared manifest is a review artifact, not an installer. Plan installation only after owner approves exact source, paths, mode, privilege and rollback:

- Snapshot exact existing deployed revision, gateway unit/drop-ins, live service health and Foundry release baseline in a private local rollback record. No secrets in report. Confirm dedicated candidate paths absent and parent paths trusted. Create NEW /srv/chernobog-observatory and /var/lib/chernobog-observatory-state with exact confirmed chernobog UID/GID and mode 0700; confirm no ACL/external writer. Do not move File Browser data. If paths already exist, do not modify ownership or permissions automatically.
- Install only reviewed helper files to root-owned /opt/chernobog-observatory (0755 directory, root-owned non-writable regular helper files 0644); root-owned /var/lib/chernobog-observatory receipt directory 0755, and management state directory root-private 0700 as defined by unit. Use bundle hashes to verify exact bytes. Deny-all root-owned policy in /etc/chernobog-observatory, no production grants. Do not give gateway Docker socket access.
- Review unit definitions and verify them on staging. Install only exact new units if explicitly approved; keep timers/socket disabled until boundaries checked. For SMART, owner observed /dev/nvme0n1 PASSED and /dev/sda unavailable. Review exact read-only NVMe grant in storage-health-nitro.conf.example; default DevicePolicy=closed until applied. If SMART cannot work under that restricted grant, report unavailable; do not expand device access or weaken gateway.
- Trade Hall collector uses fixed local omen user manager and only status properties; do not run the backup or grant credentials/home access. If systemctl user-manager access fails under the unit sandbox, report unavailable and review a narrow trusted publisher design; do not add unrestricted privileges. Verify timer/service names against host.
- The gateway-observatory.conf.example is an additive drop-in, never replace original unit or existing ReadWritePaths/ReadOnlyPaths. It adds precisely the two dedicated writable roots and reviewed read-only code/receipt directories; all feature flags remain 0. Preserve User, ProtectHome, ProtectSystem, NoNewPrivileges, capability set, existing service dependencies and pairing allowlist. Do not restart production gateway without approved backend rollout.
- Controlled staged acceptance: enable master then file read, write and large-upload separately; verify protected paths denied, revocation, actual effective managed-root access, audit durability, transfer/checksum failures, and safe mutation fixtures. Test broker deny-all then explicitly grant a harmless isolated fixture resource only; verify peer UID, action deny, audit and state refresh. Never manage a production container or critical service for tests. Verify receipt freshness, absent/stale status and no raw credential/serial/log content. Test all app regressions including Home/Overseer/Modules/System on device. No production flag changes.
- Rollback: disable new Observatory flags first; stop/disable ONLY new Observatory collectors/socket in approved environment; restore exact prior reviewed backend/unit/drop-in state and verify baseline health/pairing. Retain private roots, uploads, receipts, backups and audit data; no recursive deletion, chmod/chown, network changes, signing or OTA rollback unless separately approved. Old 3.3.2 remains deployed. Escalate uncertain mutation outcomes instead of retrying.

## 5. Foundry handoff

The actual configured branch infrastructure/operation-foundry was twelve commits behind 5dab504 and zero ahead. Review proposed branch reconciliation; do not substitute a different commit, squash away the reviewed SHA, change Foundry configuration, or issue a release request. After acceptance and explicit source-branch review, fast-forward or merge preserving exact commit ancestry, then recheck the actual configured source branch. Once reachable and remaining gates pass, use the existing protected owner-comment workflow for development, then staging, then a separate owner-approved production publication. This procedure does not request any build, production signing, backend deployment or OTA.

Return one redacted PASS/FAIL/BLOCKED report with exact SHA and date for: automated tests, valid paired owner and disposable revocation, root and effective namespace, controlled Files/management, Trade Hall/SMART/Docker receipt evidence, coverage and isolated restore, device regression, and Foundry ancestry. Do not repeat confirmed baseline checks unless changed.
