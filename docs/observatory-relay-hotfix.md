# Observatory 3.4.0 — phone relay hotfix

Status: locally verified development candidate; **Nitro staging and physical acceptance pending; production not authorized by this change.** Budget €0.

The installed phone service at port 3192 uses the old single-module relay matcher. Nested Observatory URLs bypass the relay and hit the phone core's unrelated authentication handler. The resulting 401 looks like expired pairing on Android. On 2026-12-29, missing/invalid fixtures returned the Core gateway's JSON 401 on port 3000 and the phone core's different JSON 401 on port 3192 for observatory/devices. Ready was already routed to Core. Do not repair enrollment or change credentials to address this defect.

The hotfix changes only the relay source on Nitro. It enumerates the current Android Observatory route shapes, binds GET/POST to specific operations, rejects unsupported/malformed paths and query strings (including an empty query), and passes the original Authorization header to the gateway. File names use the existing canonical %20 encoding; download chunks use path-based offset and revision, search uses path-based bounded scan, mutations use JSON bodies. There is no legitimate Observatory query parameter in the current client/server contract. Service and container identifiers are bounded. Unknown devices and sensitive resource names still require gateway policy decisions. Existing loopback/redirect/JSON/timeouts and 1 MiB request / 1,200,000-byte response caps are unchanged. Existing module and paired-authority routing remain unchanged for legitimate requests. No Android changes, gateway flag changes, new permissions, conversation archive changes, or OTA.

## Exact staged artifact

- Code and regression-test commit: 74b20c594022c59f4a8dd890a70586b82b38bbb2
- Relay SHA-256: 8430b3dbfca0b216decd4a1381b299bebad4bb9518a369f4c0389de9cc1f1012
- Original deployed relay SHA-256: 4af5c3ffdb342077b147ae065fc74b836d0165dbca4f97676355db4501af6667
- Original relay blob: 5c9612464c7135a48f64691ef3430ca95940df65 (identical at the observed deployed phone commit 8a4898733a1001be690673dbcb8224b398babc36).
- Local Node 24.20.0: 5/5 relay test entries and 13/13 total available Node test entries passed. The new HTTP staging test uses real ephemeral loopback sockets and the actual gateway and Observatory authority code, fixture credentials, and forwards to an isolated paired-authority fixture. It checks owner device listing, Files root projection, restricted /etc visibility, unauthorized/non-owner/disposable revocation behavior, and disabled file/management gates. It does not access live files, live phone/voice systems, or the real pairing database. Separate route matrix covers all current file/service/container shapes, canonical paths, wrong methods, malformed paths, queries, old module compatibility, request/response caps, redirect and loopback restrictions. Real Nitro and S26 are not yet verified.

## 1. Stage only (safe now)

Run on Nitro in the existing isolated audit checkout. This creates a separate detached worktree, reusing its installed locked dependencies. If the audit checkout or dependencies are missing, stop and locate the existing isolated checkout. No production service is touched.

```bash
(
  set -euo pipefail
  umask 077
  cd "$HOME/observatory-audit.Ilwl9N/source"
  audit="$PWD"
  test -d "$audit/node_modules"
  git fetch --no-tags origin refs/heads/infrastructure/observatory-relay-hotfix
  stage=74b20c594022c59f4a8dd890a70586b82b38bbb2
  git merge-base --is-ancestor "$stage" FETCH_HEAD
  work=$(mktemp -d "$HOME/observatory-relay-stage.XXXXXXXX")
  git worktree add --detach "$work/source" "$stage"
  cd "$work/source"
  ln -s "$audit/node_modules" node_modules
  printf '%s  %s\n' \
    8430b3dbfca0b216decd4a1381b299bebad4bb9518a369f4c0389de9cc1f1012 \
    scripts/phone-unification-relay.mjs | sha256sum -c
  node --check scripts/phone-unification-relay.mjs
  node --test tests/phone-unification-relay.test.mjs tests/observatory-relay-hotfix.test.mjs tests/unification.test.mjs
  printf '\nVerified staging path: %s\n' "$PWD"
)
```

Expected: checksum OK, relay/authorization and gateway tests pass. Report test summary and staging path, no tokens. The worktree can remain for review; do not copy it over production.

## 2. Production installation — only following explicit owner approval

This is a one-file atomic replacement with a root-private rollback copy. It restarts only chernobog-phone.service (brief mobile phone/relay interruption). It does not restart the gateway or voice service, overwrite any state, alter systemd units, or modify enrollment. Stop on any baseline mismatch; do not widen paths or change permissions. Set STAGED to the exact verified staging path printed above.

```bash
(
  set -euo pipefail
  umask 077
  STAGED="$HOME/observatory-relay-stage.REPLACE_WITH_EXACT_SUFFIX/source"
  unit=chernobog-phone.service
  base=/opt/chernobog-phone-phase2-8a4898733a1001be690673dbcb8224b398babc36
  live="$base/scripts/phone-unification-relay.mjs"
  candidate="$STAGED/scripts/phone-unification-relay.mjs"
  old=4af5c3ffdb342077b147ae065fc74b836d0165dbca4f97676355db4501af6667
  new=8430b3dbfca0b216decd4a1381b299bebad4bb9518a369f4c0389de9cc1f1012
  test "$(git -C "$STAGED" rev-parse HEAD)" = 74b20c594022c59f4a8dd890a70586b82b38bbb2
  test -f "$candidate" && test ! -L "$candidate"
  printf '%s  %s\n' "$new" "$candidate" | sha256sum -c
  systemctl is-active --quiet "$unit"
  test "$(systemctl show "$unit" -p WorkingDirectory --value)" = "$base"
  test "$(sudo realpath -e -- "$live")" = "$live"
  sudo test -f "$live"
  sudo test ! -L "$live"
  printf '%s  %s\n' "$old" "$live" | sudo sha256sum -c
  metadata=$(sudo stat -c '%u %g %a' -- "$live")
  read -r uid gid mode <<< "$metadata"
  backup=$(sudo mktemp -d /var/tmp/observatory-relay-rollback.XXXXXXXX)
  sudo chmod 0700 "$backup"
  sudo cp -a -- "$live" "$backup/relay.mjs"
  printf '%s  %s\n' "$old" "$backup/relay.mjs" | sudo sha256sum -c
  printf 'ROLLBACK DIRECTORY: %s\n' "$backup"
  tmp=$(sudo mktemp "$base/scripts/.phone-unification-relay.XXXXXXXX")
  sudo install -o "$uid" -g "$gid" -m "$mode" -- "$candidate" "$tmp"
  printf '%s  %s\n' "$new" "$tmp" | sudo sha256sum -c
  # Reconfirm baseline immediately before atomic replacement.
  printf '%s  %s\n' "$old" "$live" | sudo sha256sum -c
  sudo mv -T -- "$tmp" "$live"
  sudo systemctl restart "$unit"
  systemctl is-active "$unit"
  printf '%s  %s\n' "$new" "$live" | sudo sha256sum -c
)
```

If the restart or any subsequent verification fails, stop and use the exact rollback directory printed above. Do not automatically repeat production changes.

## 3. Nitro acceptance probes (after authorized installation)

No owner credentials are extracted or printed. Both direct Core and relayed routes must now produce the same Core 401 JSON for missing/invalid credentials. The malformed and query request must be rejected before forwarding. Existing ready route behavior must remain unchanged.

```bash
(
  set -euo pipefail
  for port in 3000 3192; do
    for route in ready observatory/devices observatory/devices/nitro/files; do
      url="http://127.0.0.1:$port/api/unification/v1/$route"
      for fixture in missing invalid; do
        h=()
        if [ "$fixture" = invalid ]; then
          h=(-H 'Authorization: Bearer observatory-invalid-fixture-000000000000')
        fi
        answer=$(curl -q --noproxy '*' -sS --max-time 5 "${h[@]}" -w '\n%{http_code}' "$url")
        printf '%s %s %s: %s\n' "$port" "$route" "$fixture" "$answer"
        test "$answer" = $'{"ok":false,"error":"unauthorized"}\n401'
      done
    done
  done
  root=http://127.0.0.1:3192/api/unification/v1/observatory
  curl -q --noproxy '*' -sS --max-time 5 -w '\nHTTP %{http_code}\n' "$root/devices?owner=fixture"
  curl -q --noproxy '*' -sS --path-as-is --max-time 5 -w '\nHTTP %{http_code}\n' "$root/devices/nitro/files/managed-storage/list/%2e%2e"
  systemctl is-active chernobog-phone.service chernobog.service
)
```

Expected query and traversal HTTP 400. If different, stop and inspect before acceptance.

## 4. Samsung S26 (no re-pair, no APK)

1. Close and reopen the already-enrolled 3.4.0 app. Do not clear storage, extract keys, or enroll again.
2. Open System / Command Centre: Nitro discovery and status load without an expired pairing prompt.
3. Open Modules / Files: root projection loads, protected directories remain restricted. Browse an approved managed-root directory; read a harmless existing text file, and download a small approved fixture if available. Do not mutate protected resources.
4. Verify Overseer, voice, existing phone module, and a previously working unified module (e.g. Tracker or Vault). Check existing enrollment/session status.
5. Where a disposable device exists, verify previously valid enrollment, revoke ONLY that disposable device through the existing approved workflow, and verify its next Observatory request fails. Do not revoke S26 or expose token values. If no disposable device exists, record this live gate as pending. Isolated fixture revocation is not real authority evidence.
6. Record pass/fail for each, including timestamp and 3.4.0 build. No OTA is necessary for this backend-only change. If any acceptance gate fails, retain evidence and rollback.

## 5. Rollback (only if an authorized installation occurred)

Use the exact root-private directory from step 2. This restores only the known original relay and restarts the same service; it does not restore/change application state.

```bash
(
  set -euo pipefail
  umask 077
  backup=/var/tmp/observatory-relay-rollback.REPLACE_WITH_EXACT_SUFFIX
  base=/opt/chernobog-phone-phase2-8a4898733a1001be690673dbcb8224b398babc36
  live="$base/scripts/phone-unification-relay.mjs"
  old=4af5c3ffdb342077b147ae065fc74b836d0165dbca4f97676355db4501af6667
  new=8430b3dbfca0b216decd4a1381b299bebad4bb9518a369f4c0389de9cc1f1012
  test "$(systemctl show chernobog-phone.service -p WorkingDirectory --value)" = "$base"
  test "$(sudo realpath -e -- "$live")" = "$live"
  test "$(sudo realpath -e -- "$backup")" = "$backup"
  test "$(sudo stat -c '%u:%a' -- "$backup")" = '0:700'
  printf '%s  %s\n' "$old" "$backup/relay.mjs" | sudo sha256sum -c
  printf '%s  %s\n' "$new" "$live" | sudo sha256sum -c
  tmp=$(sudo mktemp "$base/scripts/.phone-unification-relay.XXXXXXXX")
  sudo cp -a -- "$backup/relay.mjs" "$tmp"
  printf '%s  %s\n' "$old" "$tmp" | sudo sha256sum -c
  sudo mv -T -- "$tmp" "$live"
  sudo systemctl restart chernobog-phone.service
  systemctl is-active chernobog-phone.service
  printf '%s  %s\n' "$old" "$live" | sudo sha256sum -c
)
```

If the original or candidate digest does not match, stop rather than replacing unknown code. Retain the rollback copy. This hotfix does not close the independent SMART, backup recovery, or individual privileged-management-grant backlog items.
