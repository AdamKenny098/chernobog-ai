# Operation Genesis — staged acceptance handoff

The following two code revisions are tested locally and immutable:

- Core: `606ee6aa40e3c438bc5952be05fbbce4a0cbc054` (`development/operation-genesis-v3.5`)
- Village: `7f6ea8dfc4a3e07ee861fda6f05db81843fdc57f` (`development/operation-genesis-v3.5-live-aligned`, private repo)

Local results: 101 Core tests, 30 existing Village tests, 27 runtime tests, 3 cross-repository fixture tests — **161/161 Node tests** (includes existing regression tests). Two additional Python read-only source probe tests passed, local Python 3.13, after adjusting fixture creation for the Windows sandbox. New source probe SHA-256: `591068adb88ec71d746d742735ed5d05fdbe93e242773df2fe516c8fb60646ed`. Both code heads and modified code/test contents were verified against GitHub.

## Read-only isolated Nitro test protocol (not executed yet)

Use an existing authenticated GitHub connection for the private Village repository. Do not copy tokens or passwords into the script. Neither application is started; no npm install, Ollama request, systemd change or sudo. The new directory is deliberately retained for evidence/review. From the Nitro operator shell:

```bash
(
  set -euo pipefail
  umask 077
  work=$(mktemp -d "$HOME/genesis-acceptance.XXXXXXXX")
  mkdir -m 700 "$work/tmp" "$work/home"
  node_bin=$(command -v node)
  core=606ee6aa40e3c438bc5952be05fbbce4a0cbc054
  village=7f6ea8dfc4a3e07ee861fda6f05db81843fdc57f

  git clone --no-checkout https://github.com/AdamKenny098/chernobog-ai.git "$work/core"
  git clone --no-checkout https://github.com/AdamKenny098/chernobog-village.git "$work/village"
  git -C "$work/core" checkout --detach "$core"
  git -C "$work/village" checkout --detach "$village"
  test "$(git -C "$work/core" rev-parse HEAD)" = "$core"
  test "$(git -C "$work/village" rev-parse HEAD)" = "$village"
  test -z "$(git -C "$work/core" status --porcelain)"
  test -z "$(git -C "$work/village" status --porcelain)"

  run_node() {
    env -i PATH="$PATH" HOME="$work/home" TMPDIR="$work/tmp" \
      GENESIS_CORE_FIXTURE_ROOT="$work/core" "$node_bin" "$@"
  }
  run_node --version
  cd "$work/core"
  run_node --test --test-concurrency=1 tests/genesis-*.test.mjs | tee "$work/core-fixture-tests.txt"
  cd "$work/village"
  run_node --experimental-strip-types --test --test-concurrency=1 tests/genesis-registration.test.mjs \
    runtime/genesis-staging/*.test.mjs | tee "$work/village-fixture-tests.txt"
  run_node --test --test-concurrency=1 \
    runtime/genesis-staging/cross-repo-restart-fixture.mjs \
    runtime/genesis-staging/cross-repo-result-fixture.mjs \
    runtime/genesis-staging/cross-repo-council-fixture.mjs | tee "$work/cross-fixture-tests.txt"
  printf 'Isolated evidence directory: %s\n' "$work"
)
```

This checks only isolated Genesis tests on the actual Node/Linux environment. It does NOT certify physical host reboot, actual real model, actual auth or service ownership, real production backup coverage, or production behaviour. Do not run any application entrypoint from the incomplete Village staging source. A failed test is evidence to retain, not reason to loosen authorization.

## Remaining source evidence

The new `deploy/genesis/inspect_remaining_boundary.py` is read-only/filename-and-hash only. It restricts its scan to canonical unit working directories, traverses candidate static relative imports of the live Agent Host, and inventories tracked Overseer candidate authority/control source. It does not emit source contents, unit environment, process arguments, logs, task data or credentials. The import regex is candidate discovery, not a complete JavaScript parser; dynamic imports and excluded files still need review. The previous tool inventory found the actual Overseer Git HEAD `86f5187fdab3ee0cb1178e5898e3f141dcf099b1`, not accessible on checked GitHub branches. Review source selectively through an authorized private channel, not the public Core repo. No real adapter can be verified from guesswork.

## Development status against 3.5 acceptance

- Protected foundation and model profiles: durable isolated implementation.
- Scoped persistent memory, reviewed goals and task receipts: durable isolated implementation.
- Council collaboration, developmental/relationship observations, and bounded model-context planning: durable isolated implementation with supervisor review, not live autonomous model behaviour.
- Recovery and ownership: staging candidate with cooperative writer marker, guarded leases and flush/rename; clean reopen and simulated interruption tested. No actual abrupt process/power loss guarantee or verified all-writer participation.
- Departmental execution (Foundry creation, Village design, Sentinel monitoring): role-specific durable reviewed artifact contracts and integrated fixture rehearsal; actual effectful capabilities deliberately not granted. Full source and deterministic policy review still required.
- Remaining live work: real verified Overseer authentication/approval/revocation, host integration and explicit isolated storage ownership, actual local inference under resource limits, backup/restore, safe shutdown, deliberate physical Nitro restart with all three founding agents actually registered/active and authority retained. No release without owner-approved activation and rollback plan.

This is not a production release. The agent namespace remains hard-disabled. No permanent names, credentials, agent grants, service changes, model pulls, or OTA.

## Final staged checkpoint

Core V4 and the latest Council/department fixture were re-tested: 101/101 Core and 60/60 Village/runtime/cross-repository tests, plus 2/2 Python source-probe fixture tests. No production service access or actual inference. The user requested continued independent development; no further source or activation assumptions were made. Source-pin values above refer to tested code commits, not the later documentation-only commit.


## Nitro isolated acceptance checkpoint — 31 December 2026

The operator supplied the complete TAP transcript for Core commit `34346d78773b29a23447771ebe999f8ee0975e3b`. The pinned shallow checkout succeeded. All **54/54 Genesis-specific Core tests passed**, with zero failures, cancellations or skips, in approximately 2.5 seconds of test-runner time on Nitro. The output included Node's experimental SQLite warning, not a test failure. This verifies the protected-state, decision adapter and related fixture tests in the Nitro environment; it does not demonstrate a real authenticated issuer, production queue or deployed agent.

The updated Village candidate is `9d8d8f86c41df4514613b81cd70bd9631b1815a0` on the private live-aligned development branch. It contains the exact reviewed live permission policy plus five tests for the actual staged gateway. Local runtime tests passed 32/32. The next operator step is to run the Village registration/runtime and all three cross-repository fixtures against the updated immutable Core and Village code commits, in isolated temporary state. These new pins supersede the earlier acceptance-test pins for the next run. Do not copy credentials, start application services, enable agents, or perform a reboot during this fixture step.


### Village acceptance invocation correction

Operator's first Village run at `9d8d8f86c41df4514613b81cd70bd9631b1815a0` passed all 32 staged runtime tests. The registration test process failed to load TypeScript with `ERR_UNKNOWN_FILE_EXTENSION` under Nitro Node 22.22.1. The repository's package.json test script explicitly uses `--experimental-strip-types`; the acceptance invocation omitted that flag. Use the same flag for the isolated registration test on Nitro. The cross-repository suite did not run because the shell correctly stopped on the failed registration test process. No runtime logic or production configuration changes are required for this invocation correction; registration and cross-repository results remain pending.


## Completed isolated Nitro acceptance — 1 January 2027

Operator-supplied TAP transcripts verify the immutable Core `34346d78773b29a23447771ebe999f8ee0975e3b` and Village `9d8d8f86c41df4514613b81cd70bd9631b1815a0` code candidates:

| Suite | Passed | Failed |
| --- | ---: | ---: |
| Core Genesis | 54 | 0 |
| Village staged runtime | 32 | 0 |
| Cross-repository fixture | 3 | 0 |
| Village registration | 5 | 0 |
| Total | 94 | 0 |

Registration required a tooling workaround: Nitro's Node v22.22.1 lacks compiled-in TypeScript support (ERR_NO_TYPESCRIPT). The operator ran the existing Village TypeScript compiler via a temporary ESM loader restricted to the four reviewed registry source files in the exact isolated checkout. No install or service change occurred. Five registration tests then passed; the earlier load failures are retained as tooling evidence, not silently counted as test successes. The three cross-repository tests independently passed on Nitro (reviewed shared goal, persistent founding records and task recovery, private result receipt reconciliation). These use fixture principals/providers, not the live Overseer or actual inference. The final successful registration run checked the checkout SHA and clean status before starting.

Next acceptance is a strictly isolated smoke of actual local inference using the staged adapter, synthetic role-specific context and the already-installed model. It must not grant tools, register/activate agents or treat generated text as evidence of actual work. The real authenticated authority binding, protected production storage, deployment/rollback, and physical restart acceptance remain pending.
