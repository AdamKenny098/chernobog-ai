# Observatory host diagnostic procedure

Run on Nitro only. This is a read-only evidence collection procedure, not deployment or release authorization. No service changes, permission changes, credential display, backup extraction into live paths or production writes. Record the date, host, command results, and errors; redact sensitive paths or names as appropriate. Do not paste credentials.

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

Record which port is the actual gateway. Expected on that gateway: missing and syntactically valid but unknown bearer rejected (401; an unavailable authority must fail closed). 404 on an unrelated service does not count. Verify valid owner access via existing paired mobile diagnostics, not by extracting a token from the phone or exposing a credential. Verify revocation using a separately paired disposable test device and revoke that test device only; confirm the next request fails without relying on a cached client session. Do not revoke the S26 owner device. Existing evidence from fixture tests does not prove live revocation.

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
  for path in /srv/storage /srv/storage/observatory /root /etc /home; do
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
