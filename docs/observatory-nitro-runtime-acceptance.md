# Nitro Observatory runtime acceptance (isolated)

The backend preparation passed on Nitro for candidate 0dacf8362658ac6387803b5a2195233b2e7bb214: eight helper files, deny-all policy, unit verification zero, both dedicated paths read/execute/write as the existing gateway identity. The active gateway's working directory is a versioned Unification release, not its unrelated current symlink. Neither is modified by this test. Nitro rejected the existing releases ancestry before creating a release. The revised tool uses a new root-owned /srv/chernobog-observatory-releases parent, verifies its ancestry and ACLs, and does not change the existing release tree's ownership or permissions.

## Run once after the successful preparation

This pins the runtime script to its independently verified commit and checksum, copies a root-owned temporary tool, and runs its disposable staging test. It checks the existing preparation receipt and exact unchanged candidate checkout. It requires the managed root to be empty and ports 3315–3317 free; it refuses conflicts rather than overwriting. It creates a new separately named release from the exact Git tree plus the prepared build/dependencies, seals the copy, and starts only two temporary, loopback-only systemd units under the dedicated unprivileged gateway account, with scratch state and no production credentials. Management and journal operations remain disabled.

```bash
(
  set -euo pipefail
  umask 077
  cd "$HOME/observatory-audit.Ilwl9N/source"
  git fetch --no-tags origin refs/heads/infrastructure/observatory-backend-rollout
  stage=640b9b866b7790b0f88736cdbfd7f44212358569
  digest=4a3e1d002188df1826cd12f760d9b2aeace2ce69f31f4aa735ff3914967b9529
  git merge-base --is-ancestor "$stage" FETCH_HEAD
  work=$(mktemp -d "$HOME/observatory-runtime.XXXXXXXX")
  git show "$stage:deploy/observatory/stage_nitro_runtime.py" > "$work/stage.py"
  printf '%s  %s\n' "$digest" "$work/stage.py" | sha256sum -c
  python3 "$work/stage.py" self-test
  root_script=$(sudo mktemp /run/observatory-runtime.XXXXXXXX)
  sudo install -o root -g root -m 0600 "$work/stage.py" "$root_script"
  printf '%s  %s\n' "$digest" "$root_script" | sudo sha256sum -c
  sudo /usr/bin/python3 -I "$root_script" accept
)
```

The acceptance checks missing bearer, other paired device and owner pairing, unknown managed root denial, create/download/preview and small resumable transfer checkpoint/checksum, blocked management and revocation of the disposable owner against the isolated authority. It uses only nonsecret fixture files in the newly dedicated Files root, retains fixtures/audit evidence, stops only its unique transient units, and writes a private runtime receipt. It never uses the real S26 pairing, production state, live gateway or a real service as management test target. If a staged operation returns uncertain, stop rather than retrying or deleting the fixture. The sealed release and private receipt are retained for separately reviewed cutover; do not activate them blindly.

Development verification: syntax and static self-test local. POSIX copy, unit isolation, network binding, actual HTTP routes and revocation require Nitro execution. A successful smoke does not establish full transfer fault coverage, live S26 access, privileged collector/broker runtime, or backup coverage/recovery. Those remaining gates and explicit approved production cutover/OTA still apply. The test stops without switching any release symlink, restarting the running service, enabling permanent service units or publishing OTA. If the test stops before writing a runtime receipt, retain the stage and return the blocker; do not run it a second time without checking the fixture root and transient units.
