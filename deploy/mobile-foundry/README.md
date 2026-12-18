# Operation Foundry

Nitro runs Android builds, tests, signing and OTA publication. A systemd user timer polls a locked issue in `AdamKenny098/chernobog-ai` over the public GitHub REST API every three minutes while idle. The worker accepts new plain comments from the GitHub repository owner's numeric account ID with the `OWNER` association. It fetches the configured release branch, verifies Git objects, and checks that the requested full commit is in its history before checking it out in a fresh directory. Opening a pull request, pushing a branch or writing as a collaborator cannot start the worker. Use a release branch whose writers and contents you trust. Builds run under the existing Nitro OTA owner's account.

The repository is public. A self-hosted GitHub Actions runner attached directly to it would make Nitro available to workflows from a public repository. Foundry uses outbound HTTPS by design. It needs no GitHub token, public Nitro listener, Windows build machine or paid service. The release issue and commands are public. Keep credentials, service configuration and logs on Nitro.

## Before the first run

1. Create a GitHub issue named **Chernobog Mobile releases** in this repository and use **Lock conversation**. Keep the issue number. The release trigger uses owner comments on this one issue.
2. On the S20 FE, open Chernobog's **Updates** dialog and read the installed numerical code. Have the highest code ever installed on the phone or allocated on other channels available. The worker inventories live OTA APKs and records its own allocations afterward.
3. Have the existing production keystore path, alias and passwords available locally on Nitro. Use the same non-root Nitro account that owns the OTA files and runs the OTA service. Have someone authorized for local administration enable systemd linger for that account if your system denies the installer's `loginctl enable-linger` request.

Run this one block in the existing Nitro shell:

```bash
(
  set -euo pipefail
  install_dir=$(mktemp -d "$HOME/foundry-install.XXXXXX")
  git clone --single-branch --branch infrastructure/operation-foundry \
    https://github.com/AdamKenny098/chernobog-ai.git "$install_dir"
  bash "$install_dir/deploy/mobile-foundry/install.sh"
)
```

The installer shows the signing certificate, APK inventory, current manifest code and digest, and verifies that the configured OTA URL serves the live manifest and APK. The defaults use Nitro's existing JDK, SDK, build-tools 36.0.0 and OTA service. For an end-to-end host network check, use the HTTPS update directory configured on the phone if Nitro can reach it. The loopback URL is suitable for verifying the server origin. The password prompts hide input. Configuration and signing inputs are stored with mode 0600 under `~/.config/chernobog-foundry`. Keep that directory private. Check the printed fingerprint against the deployed signing identity before posting the first staging request.

The timer starts with the existing OTA owner and keeps running after logout. Creation timestamps at or before initialization are ignored. The installer does not submit a request or restart Chernobog's apps or OTA server. To upgrade the worker, review the new checkout and rerun the same block when no job is active. The install retains local config, receipts and the version counter.

## Initiate a release

Sign in as the GitHub repository owner. Post one of these as a **new comment** on the locked issue, substituting the exact 40-character lowercase commit SHA and approved version name. The commit must be in the history of the branch selected during setup. Update `source_branch` on Nitro if you later move the release source to a different protected branch. GitHub edits to an existing comment do not resubmit it.

```text
/foundry development FULL_COMMIT_SHA 3.3.0
/foundry staging FULL_COMMIT_SHA 3.3.0
/foundry production FULL_COMMIT_SHA 3.3.0
```

- **Development** runs Android unit tests and release lint and retains a debug APK. It uses a test version code and does not reserve a release code, read signing secrets, or publish.
- **Staging** runs unit tests and release lint, assembles and signs with the existing key, verifies certificate continuity and package metadata, and rehearses OTA promotion and withdrawal on copies. The signed candidate and its manifest remain in the private job directory.
- **Production** authorizes a fresh signed build and all staging checks, followed by OTA publication. It reserves a new code above the live, retained, installed floor and previously allocated codes. Staging and production have separate allocations. With the new APK stored under its unique filename, the worker verifies the exact bytes through the OTA server before atomically replacing `latest.json`. It reads both back over HTTP and keeps the previous manifest and APK. Ordinary development traffic cannot publish.

Send development first, then staging, then a production request after approving the live release. A production comment is the approval. No terminal interaction follows it. On the S20 FE with Tailscale connected, open **Updates → Check for updates**, confirm the expected version, tap **Install** and approve Android's installer. The existing app checks the manifest, APK SHA-256, package, version and signer. Android may ask once to allow Chernobog to request installs. Verify the new numerical code afterward.

## Logs, retry and recovery

GitHub displays the accepted request text. The identifier at the end of the comment permalink, after `issuecomment-`, is also the Nitro receipt directory. Read build output and receipts from the existing Nitro account:

```bash
journalctl --user -u chernobog-mobile-foundry.service --since today --no-pager
ls -l "$HOME/.local/state/chernobog-foundry/jobs"
systemctl --user list-timers chernobog-mobile-foundry.timer --no-pager
```

If a run failed or Nitro stopped mid-job, inspect the receipt, journal and current OTA manifest. A receipt can still say `started` after a hard interruption. The current manifest is authoritative if work stopped during final confirmation. After resolving the issue, post a fresh comment with the same request. The old comment cannot replay. Codes reserved by a failed signing or publication attempt stay reserved. Keep the state directory and retained OTA APKs in the existing Nitro backup plan. In particular, preserve the counter and installed floor when restoring Nitro.

To withdraw the current production release, post a fresh owner comment:

```text
/foundry withdraw PRODUCTION_COMMENT_ID
```

The worker checks that the target request's manifest is still live, validates the older APK and its signer, and restores the retained previous manifest atomically. Both APKs remain available. Phones that already installed the withdrawn APK require a **forward recovery**. On the approved branch, revert the faulty app changes while preserving Foundry's version support, then send a new production command for that reviewed commit with an appropriate new version name. Foundry gives it a higher code, allowing Android to update in place. Restoring a manifest cannot downgrade an already-upgraded phone.

## Verification

Run the fixture suite without building Android:

```bash
PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s deploy/mobile-foundry -v
```

This suite uses inert APK fixture bytes and a stub signer. It runs the actual promotion shell script and a loopback HTTP server. Nitro's real staging and production builds, signing, existing service status and phone acceptance must be verified on their respective systems.
