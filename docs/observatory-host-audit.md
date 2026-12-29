# Historical Observatory host diagnostic procedures

**Superseded for the current candidate.** Use [Final remediation and Nitro acceptance](observatory-remediation-acceptance.md), which incorporates the latest owner evidence and the relocated Files root. The old /srv/storage/observatory candidate is explicitly retired; do not create or enable it. The material below is retained solely for prior-commit evidence and historical reference, not as instructions to repeat unchanged audits.

---

# Nitro verification — remaining gates and changed code (2026-12-29)

**Read-only collection and isolated fixture testing only. No production deployment, privileged activation, or OTA approval.** Original baseline runbook is retained below for reference, but do not rerun already completed gateway missing/invalid tests, service identity or successful job checks unless the running configuration changes. Owner-reported baseline at commit `577d59b01950e3afded7d34f24836880a70acc41`: Linux 10/10, Node 35/35, Android 25/25, zero lint errors; 3000 and 3192 returned 401 for missing/invalid bearer, 3196 returned 404; UID 999/GID 981, CapEff 0, NNP enabled; Homelab and Trade Hall jobs successful. This is not evidence of valid owner access, revocation, effective namespace permissions, coverage, recovery or the changed implementation.

## Run now: one isolated checkout, one verification bundle

Run from the existing isolated audit checkout as the normal non-root Nitro user. Set the exact reviewed candidate SHA; use a fresh isolated checkout if the previous one is dirty. Do not run these commands from a live service checkout. Locked dependencies and native SQLite must exist in the audit checkout (as previously demonstrated). If missing, prepare them only there after review.

```bash
(
  set -euo pipefail
  expected=REPLACE_WITH_EXACT_REVIEWED_SHA
  [[ "$expected" =~ ^[0-9a-f]{40}$ ]]
  test "$(id -u)" -ne 0
  test "$(git rev-parse HEAD)" = "$expected"
  test -z "$(git status --porcelain --untracked-files=no)"
  printf 'Reviewed commit %s\n' "$expected"
  # Re-test changed Linux fixtures using Nitro's normal permissive umask.
  (umask 0002; PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s deploy/observatory -p 'test_*.py' -v)
  node --test lib/observatory/*.test.mjs tests/unification.test.mjs
  printf '\n--- Foundry source (only) and ancestry ---\n'
  branch=$(python3 - <<'PY'
import json, pathlib, re
try:
    p = pathlib.Path.home() / ".config/chernobog-foundry/config.json"
    with p.open() as f:
        branch = json.load(f).get("source_branch")
    if not isinstance(branch, str) or not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_./-]{0,159}", branch):
        raise ValueError("invalid branch")
    print(branch)
except (OSError, ValueError):
    raise SystemExit("BLOCKED: source branch unavailable")
PY
  )
  git check-ref-format "refs/heads/$branch"
  printf 'Configured Foundry source: %s\n' "$branch"
  # Fetch only into this isolated checkout, after confirming origin is AdamKenny098/chernobog-ai.
  git fetch --no-tags origin "refs/heads/$branch:refs/remotes/origin/$branch"
  if git merge-base --is-ancestor "$expected" "refs/remotes/origin/$branch"; then
    echo 'PASS: reviewed commit reachable from configured Foundry branch'
  else
    echo 'BLOCKED: review release-source branch reconciliation; do not change production configuration'
  fi
)
```

If the branch fetch or ancestry check is blocked, keep the exact SHA and stop before any Foundry request. Do not print the full config. Do not merge/change release source without review. If the isolated checkout has a different commit, fetch the designated Observatory branch and checkout the reviewed SHA **only in that isolated checkout**, preserving the previous test evidence.

## Remaining live evidence, same session

- Confirm which already-tested listener is the actual S26 paired gateway using normal app diagnostics. Record successful valid owner request and endpoint identity, no bearer/token extraction. Pair a disposable test device through the established pairing workflow; revoke only that device; verify a new request fails. Do not revoke S26.
- Run the descriptor/DAC probe in historical section 2 against the actual gateway PID; include root, candidate managed root and private state directory. Confirm private root ancestry, UID, 0700, no symlinks/mount escapes, no ACL grants/other writers and no sensitive application state. If File Browser or other workloads can write the root or ancestry, lock Files and redesign the root. Do not chmod/chown or modify service settings.
- Backup evidence: collect actual dataset coverage from the existing local runbook, including Foundry state and relevant application components; restore selected nonsecret test data into a new private scratch directory using the approved existing backup tool, verify checksums/expected records and record evidence ID tied to exact run. Successful backup exit remains insufficient. See historical section 3; do not guess an archive format or restore into a deployed path.
- Review management broker root-owned exact grants, socket peer UID, protected services, audit location and systemd unit boundaries. Use a harmless disposable fixture only in a dedicated isolated backend, retain deny-all in production. No gateway Docker socket or root service.
- Controlled staged Files: run existing path/inode and negative tests; test changed search cap/partial and omission of secrets, chunk revision invalidation, pause/resume, wrong-owner session rejection, malformed/oversize chunks, offset conflict, disk-full, interrupted begin/chunk/finish, checksum mismatch, no-overwrite collision, two-session quota, cancellation, orphan reconciliation and audit durability. Test source changed mid-upload and verify destination hash. Use disposable nonsecret files and verify no live data changes. The new upload fixture is not covered by the old Nitro 10/10.
- Journal/SMART/Docker: confirm fixed receipt schema, missing/stale behavior, safe metadata redaction, actual container state and history; verify isolated unit files with systemd-analyze verify and separately approve exact device read-only grants before enabling the optional SMART collector. No raw log messages, keys, signing state, environment or unrestricted device access. Journal metadata flag, large upload flag and all privileged capabilities remain disabled in production.
- Verify native Files/Command Centre interactions in a development build, including large upload/download pause, resume, discard, thumbnail limits, progress, errors and revocation. Test normal Home/Overseer/Modules/System. Record results. Android JVM and lint checks do not replace device regression.

## Handoff

Return one table of PASS/FAIL/BLOCKED, date, exact reviewed SHA and observation for each remaining gate. The candidate must not be declared full until identified implementation gaps are addressed and host gates verified. Then owner may request Foundry **development** on the exact reachable commit, followed by staging and explicit owner review. No production comment, backend production rollout, privileges activation or OTA publication is authorized by this procedure.

---

## Historical baseline procedure (retain for reference only)


Run on Nitro only, from the existing non-root owner account. Start with sections 1–3 and 5–6 in one session, then return the evidence checklist below. This is a read-only evidence collection procedure, not deployment or release authorization. No service changes, permission changes, credential display, backup extraction into live paths or production writes. Record the date, host, command results, and errors; redact sensitive paths or names as appropriate. Do not paste credentials.

## 1. Gateway authorization and sandbox
```bash
systemctl show chernobog.service -p MainPID -p User -p Group -p ProtectSystem -p ProtectHome -p NoNewPrivileges
pid=$(systemctl show chernobog.service -p MainPID --value)
if [ "$pid" -gt 0 ]; then
  sudo awk '/^(Uid|Gid|Groups|CapEff|NoNewPrivs):/{print}' "/proc/$pid/status"
fi
for port in 3192 3000 3196; do
  url="http://127.0.0.1:$port/api/unification/v1/diagnostics"
  missing=$(curl -q --noproxy '*' -s -o /dev/null --max-time 3 -w '%{http_code}' "$url") || continue
  invalid=$(curl -q --noproxy '*' -s -o /dev/null --max-time 3 -w '%{http_code}' -H 'Authorization: Bearer observatory-invalid-fixture-000000000000' "$url") || continue
  printf 'Port %s: missing=%s invalid=%s\n' "$port" "$missing" "$invalid"
done
```

Record which port is the actual gateway (confirm against the working paired app, not an arbitrary HTTP listener). Expected on that gateway: missing and syntactically valid but unknown bearer rejected (401; an unavailable authority must fail closed). 404 on an unrelated service does not count. Verify valid owner access via existing paired mobile diagnostics, not by extracting a token from the phone or exposing a credential. Verify revocation using a separately paired disposable test device and revoke that test device only; confirm the next request fails without relying on a cached client session. Do not revoke the S26 owner device. Existing evidence from fixture tests does not prove live revocation.

## 2. Effective browse-root prerequisites
Mount namespace and DAC evidence, not an unrestricted filesystem test. Run only on the confirmed gateway process. These are permission checks, not file reads or writes. The process UID/GID and supplementary groups are matched; systemd syscall restrictions and application-level access must still be verified through dedicated test endpoints later.

```bash
pid=$(systemctl show chernobog.service -p MainPID --value)
if [ "$pid" -gt 0 ]; then
  uid=$(sudo awk '/^Uid:/{print $3}' "/proc/$pid/status")
  gid=$(sudo awk '/^Gid:/{print $3}' "/proc/$pid/status")
  groups=$(sudo awk '/^Groups:/{for(i=2;i<=NF;i++)printf "%s%s",(i==2?"":","),$i}' "/proc/$pid/status")
  groupopt=(--clear-groups)
  [ -z "$groups" ] || groupopt=(--groups "$groups")
  for path in /srv/storage /srv/storage/observatory /var/lib/chernobog-observatory-state /root /etc /home; do
    for mode in r x w; do
      if sudo nsenter --target "$pid" --mount -- /usr/bin/setpriv --reuid "$uid" --regid "$gid" "${groupopt[@]}" --no-new-privs /usr/bin/test "-$mode" "$path"; then
        printf '%s %s=yes\n' "$path" "$mode"
      else
        printf '%s %s=no-or-probe-failed\n' "$path" "$mode"
      fi
    done
  done
fi
```

Do not infer that OS-readable paths are approved mobile roots. /etc, /root and other home directories must be rejected by application policy independently of DAC. /srv/storage may contain sensitive application data; only explicitly approved, audited subdirectories can be enabled. Do not chmod/chown anything as part of this audit. If any identity or namespace command fails, record the error rather than interpreting it as an access denial.

## 3. Backup schedules and existing executions
```bash
systemctl list-timers --all --no-pager | grep -Ei 'backup|chernobog' || true
systemctl show homelab-backup.service -p Result -p ExecMainStatus -p ActiveState -p ActiveEnterTimestamp -p InactiveEnterTimestamp
systemctl --user list-timers --all --no-pager | grep -Ei 'backup|chernobog' || true
systemctl --user show chernobog-trade-hall-backup.service -p Result -p ExecMainStatus -p ActiveState -p ActiveEnterTimestamp -p InactiveEnterTimestamp
```

Determine the actual backup runbook locally; record backup job name, schedule, last run and exit result, exact logical dataset coverage (Chernobog state, Village, Overseer, Phone Core, Trade Hall as applicable), verification checksum result, retention, recovery record ID and time. Do not publish backup filenames containing sensitive information, any encryption keys, secrets or raw environment files. A successful job is not a recovery demonstration.

For isolated restore use the existing verified tool/runbook with a new private scratch directory on an approved non-production destination. First enumerate/sanitize the archive manifest and verify checksums; reject absolute/traversal paths and links that escape scratch. Restore only selected nonsecret test data into scratch, validate expected records and counts/checksums without starting live services, record the tool version, artifacts and result. Do not overwrite or point live services at restored files. If the runbook/archive format or destination is unknown, stop and supply the redacted backup runbook rather than guessing a restore command.

## 4. Return a single evidence bundle

Return gateway HTTP codes, existing valid pairing and disposable-device revocation results, sandbox probe outcomes, service/timer status, redacted coverage matrix, and isolated recovery evidence or explicit blocker. Later staged Observatory tests must separately demonstrate application-level protection, path handling and mutation rejection. All gates remain open until evidence is reviewed.

## 5. Isolated development verification for new helpers (do not deploy)

In a reviewed Observatory checkout, as an unprivileged user, run `python3 -m unittest discover -s deploy/observatory -p 'test_*.py'` and `node --test lib/observatory/*.test.mjs tests/unification.test.mjs`. The openat2 test uses isolated temporary roots, links and a FIFO; the fixture must pass on Linux rather than be skipped. This is separate from real service namespace evidence. Do not run management broker against live resources as part of this test. If the private approved managed root cannot be isolated from File Browser/container writers or sensitive state, leave Files read disabled and revise the root design. Review the proposed Docker collector and management broker systemd units with `systemd-analyze verify` in isolation, record results, and do not install/start them or grant any resources until owner-approved backend deployment review. Docker collector receipt ingestion, SQLite history persistence, file reader and management remain disabled absent explicit server flags and approved host configuration. The broker default policy grants nothing. No new production requests should be submitted to Foundry until the existing release gates are reviewed.

## 6. One-session verification additions (2026-12-29)

Use an isolated checkout of the exact reviewed Observatory commit. This does not replace the live gateway or change any service. Record the full SHA before testing; stop on mismatch or dirty source. Run as the normal Nitro administrator account, never root. The following block may be run from that checkout after confirming its origin and reviewed SHA (replace the placeholder):

```bash
(
  set -euo pipefail
  expected=REPLACE_WITH_REVIEWED_40_CHARACTER_SHA
  [[ "$expected" =~ ^[0-9a-f]{40}$ ]] || { echo "BLOCKED: set reviewed SHA"; exit 1; }
  test "$(id -u)" -ne 0
  test "$(git rev-parse HEAD)" = "$expected"
  test -z "$(git status --porcelain --untracked-files=no)"
  printf 'Reviewed commit: %s\n' "$expected"
  node --version
  python3 --version
  PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s deploy/observatory -p 'test_*.py' -v
  node --test lib/observatory/*.test.mjs tests/unification.test.mjs
  git status --short --untracked-files=no
)
```

If no checkout exists, prepare a **new private scratch checkout** of the reviewed commit instead of changing an active deployment checkout. A missing dependency or tool is BLOCKED, not a reason to run a production install. All Linux-only tests must execute without skips. The Python suite uses temporary directories and inert management fixtures, not the live managed root or real resources. The Node suite may use ephemeral loopback servers and temporary SQLite files.

### 6.1 Root and service baseline (read-only)
```bash
printf '\n--- Candidate path ownership and mount ---\n'
for path in /srv/storage /srv/storage/observatory /var/lib/chernobog-observatory-state /opt/chernobog-observatory; do
  if sudo test -e "$path"; then
    sudo stat -c '%F mode=%a uid=%u gid=%g %n' -- "$path"
    findmnt -T "$path" -n -o TARGET,FSTYPE,OPTIONS
  else
    printf '%s: absent (not enabled)\n' "$path"
  fi
done
printf '\n--- Existing infrastructure ---\n'
systemctl is-active chernobog.service docker.service
sudo docker ps --format '{{.Names}} {{.State}}'
systemctl --user is-active chernobog-mobile-foundry.timer
systemctl --user list-timers chernobog-mobile-foundry.timer --no-pager
printf '\n--- Foundry source branch only ---\n'
python3 - <<'PY'
import json, pathlib, re
p = pathlib.Path.home() / ".config/chernobog-foundry/config.json"
try:
    with p.open() as f:
        branch = json.load(f).get("source_branch")
    if isinstance(branch, str) and re.fullmatch(r"[A-Za-z0-9_./-]{1,160}", branch):
        print("Foundry source_branch:", branch)
    else:
        print("BLOCKED: source branch unavailable")
except (OSError, ValueError):
    print("BLOCKED: configuration unavailable")
PY
```

Never print the full Foundry configuration, environment, signing material, Docker inspect output, logs, or token database. Review locally whether each existing required service remains healthy (File Browser, Homepage, Portainer, Uptime Kuma, Nginx Proxy Manager, AdGuard Home, Audiomuse, Navidrome, Beets, Backup Status, Chernobog Voice). Container names alone do not prove application health. Verify File Browser's /srv/storage mount and effective identity locally, including whether any other container/process can modify the proposed private root or its parents. A private root owned by chernobog (0700), stable trusted ancestry, no other writers/ACL grants, no sensitive content, and private state directory are mandatory. Do not repair with chmod/chown, broad Docker access, or a loosened systemd sandbox. If isolation is not demonstrable, redesign the root outside the shared mount before enabling Files. Confirm effective filesystem rights under the running gateway, not merely the owner shell.

### 6.2 Controlled application-level verification — later isolated staging only

Do not start this section until an isolated backend configuration, throwaway paired device, same unprivileged gateway identity and dedicated scratch managed root have been reviewed. Do not enable flags in production. Review the fixed helper paths and root-owned installation source; do not copy source directly from an unreviewed checkout. The root broker must retain its empty deny-all example until exact harmless fixture grants are approved. Do not grant management of gateway, networking, Docker daemon, backup, update, or security-critical services. Never use a real production container for start/stop testing.

| Gate | Expected evidence |
|---|---|
| Authentication | Missing/unknown bearer 401; valid paired owner succeeds; non-owner and revoked disposable device rejected even after cached prior reads. No tokens in evidence. |
| Lockdown | Master off returns 503; read off never dispatches helper; write off and management off deny mutation. |
| Path/inode protection | Reject /root, /etc, homes, unknown roots, traversal/double-encoding, symlinks, magic links, hardlinks, FIFO, child mounts and restricted names. No out-of-root bytes returned. Use temporary sentinel fixtures, never actual secrets. |
| File writes | Create folder and file, edit with correct hash, reject stale hash, upload/download checksum equality, rename/move without overwrite, ZIP integrity, multi-select recycle then restore, confirm purge only for supported entries. Protected destination, oversized/malformed request, unauthorized actor and mismatched confirmation must fail. |
| Fault handling | Simulate disk-full and interruption in scratch, verify durable requested/result audit, uncertainty surfaced and no automatic retry; ensure restore collision cannot overwrite; verify bounded scans and concurrent requests. |
| Management | With empty policy, every command denied; grant one harmless isolated fixture and one action only, verify details expose exactly that action, success and actual state after refresh, ungranted actions/targets denied, revoke grant and verify rejection. Record broker peer/permissions and audit evidence. |
| Containers | Confirm fresh bounded receipt matches observed fixture status/resources. Missing/stale receipt must display unavailable, not empty. No gateway Docker socket access. |
| Backup | Publish no recovery badge unless isolated restore evidence matches exact run and coverage. Missing/failed/stale receipt is not a recoverability claim. |
| Regression | Existing Home, Overseer, Modules, System, pairing, existing gateway routes and retained 3.3.2 service behavior; Android Files and Command Centre incl. lock state, cancellation and uncertain outcomes. |

Collect the above on test data only. Rollback/remediation: disable only the affected isolated feature, retain audit evidence, correct reviewed code/design and rerun the failing gate; if scope or actor is uncertain stop. Never retry an uncertain mutation without checking state. Do not restart or reconfigure existing production services to pass these tests.

### 6.3 Backup coverage and recovery receipt

Use section 3 rather than guessing backup tooling. For each job provide the schedule, last run UTC, result, dataset coverage, verification/checksum, and for each recovered dataset the exact run timestamp, restore evidence ID, isolated destination description, expected/observed validation and outcome. Include Chernobog gateway/device pairing and application state, all relevant modules, Foundry counter/receipts/OTA retained manifests (without key material), and managed Files where intended. Review coverage locally; disclose gaps. Do not expose keys, credentials or sensitive file contents. Failed or missing restore evidence remains BLOCKED.

### 6.4 Candidate handoff — no release request in this procedure

1. Reconcile all FAIL/BLOCKED gates and remaining feature gaps in the persistent tracker; do not silently waive a gate.
2. Confirm the exact reviewed commit's ancestry in the **actual configured Foundry source branch** using a separate checkout with a current fetch. If the branch does not contain it, stop for an explicitly reviewed source-branch reconciliation; do not change Foundry configuration or merge into the live release source casually.
3. When ready, owner may submit a new `/foundry development FULL_COMMIT_SHA 3.4.0` comment on the existing locked release issue. This runs development tests without production signing, reservation or OTA publication. Record exact SHA, receipt ID and outcome.
4. Only after development succeeds and review is complete, request separate staging verification. Staging is not production deployment. Backend rollout requires separate owner-reviewed plan, health checks and rollback. No production request without explicit owner approval.

### 6.5 Single returned evidence bundle

Return one redacted report with each item **PASS / FAIL / BLOCKED**, date and relevant observation:
- reviewed SHA, host identity (nonsecret name), tool versions, Linux and Node test counts/skips;
- actual gateway port and missing/invalid HTTP codes, paired owner and disposable revocation result;
- service sandbox UID/groups/no capabilities/no-new-privs and namespace permission checks;
- private-root ancestry, exclusive writer and sensitive-content review; protected path tests and write/audit fault tests;
- existing service and Docker receipt health, broker policy/grant and negative tests;
- backup schedule/coverage/isolated restore evidence;
- Android regression results, Foundry source branch/ancestry and subsequent development receipt (if initiated separately);
- every uncovered feature, diagnostic error and remediation decision.

This runbook does not authorize deployment, production mutation, OTA publication or a new Foundry request by itself.
