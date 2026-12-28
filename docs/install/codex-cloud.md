# Managed Codex Cloud

Use this guide to prepare HolyAgent in OpenAI's managed Codex Cloud environments. The shortest route is adding [one setup line](#the-setup-script-line) to your personal environment's **Install script**. For local Codex on your own machine, see [Native Codex](codex-native.md).

> **Experimental and untested.** Managed Codex Cloud has not been tested in a real environment; pull requests with tests and fixes are welcome. Local native Codex remains supported.

## Rules for agents running in Codex Cloud

Follow this guide only when task metadata or the user identifies a managed Codex Cloud environment. Because Codex Cloud provides no reliable runtime signal on its own, setup never guesses.

Ask **zero questions**, even when a question tool is available. Do not run local Codex, Pi, or Claude setup, do not start another task, and do not edit the project's `AGENTS.md`. Give the environment owner the steps below, state clearly that this route is untested, and report package installation, profile configuration, native discovery, and native use separately.

## The setup-script line

1. Open **Settings → Codex Cloud → Environments** and edit your personal environment.
2. Append this line to the **Install script**, keeping any commands already there:

   ```sh
   (cd ~ && bunx --bun holyagent@latest setup codex --cloud --non-interactive)
   ```

3. Run the script and inspect its log for `!` lines, which indicate steps that did not complete.
4. Save and publish the environment, then verify it in a new managed task ([Verify the new managed task](#verify-the-new-managed-task)).

The container needs Bun on `PATH` and network access to npm and Context7. Changing to `~` first prevents `bunx` from reading a repository's own `bunfig.toml` or `.npmrc`.

### What it sets up and optional flags

This line runs [native Codex setup](codex-native.md) non-interactively against `CODEX_HOME` (or `~/.codex`): it writes `AGENTS.md`, the ten `agents/holyagent-*.toml` profiles, `config.toml`, the local marketplace, plugin installation through the container's `codex`, and `ctx7`. It never installs or updates Codex itself.

| Flag                                                                                                    | What it does                                                                              |
| ------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `--dry-run`                                                                                             | Preview changes without writing                                                           |
| `--codex-home <absolute-dir>`                                                                           | Target a different Codex profile directory                                                |
| `--channel dev` or `<version>`                                                                          | Follow prereleases or pin a release (match `holyagent@<channel>` in the line)             |
| `--skip-ctx7`                                                                                           | Skip `ctx7` setup when Context7 is blocked                                                |
| `--force`                                                                                               | Replace a conflicting `AGENTS.md` with a backup (`AGENTS.override.md` still blocks setup) |
| `--telemetry true\|false`, `--telemetry-remote create\|<url>\|none`, `--telemetry-autosync true\|false` | Set your [telemetry choices](../guide/telemetry.md#choosing-at-setup)                     |

### Failures and gaps

If an individual setup step fails, it prints a `!` line and a `~ cloud:` note, then exits 0 so the container image still builds. Always read the Install-script log before publishing, because nothing surfaces those failures when a task starts. Invalid CLI arguments or a failed `bunx` fetch still exit nonzero (append `|| true` if you want to ignore those as well).

**Unverified:** whether Codex Cloud's managed launcher reads this profile at startup has not been verified. Use either this setup line or the JavaScript installer below, never both.

## Verify the new managed task

Check these five steps in order inside a **new managed task** created from your published environment:

1. **Native origin first.** Before running shell commands or reading `SKILL.md` files manually, note which skills Codex lists on its own (name, source, and version), or record `Unknown` if Codex does not show them.
2. **Snapshot delivery.** Match `install-receipt.json` (or the setup-script log for the one-line route) against the saved Install log: marker, package manager, prefix, bin directory, release version, and commit or SHA-256 for a candidate. Run `--version` using the absolute launcher paths and separately by bare name on the unchanged task `PATH`. Do not edit `PATH` or reinstall during the task.
3. **Anonymous documentation.** Using the verified `ctx7` launcher, a throwaway home directory, and no credentials, run `library react "useState React 19 API" --json` and `docs /reactjs/react.dev "React useState initial state" --json`. If blocked, report it as blocked without requesting API keys.
4. **Native discovery.** Compare Codex's initial skill list against the release catalog. Pass only if the skills arrived from the prepared environment without manual loading.
5. **Native use.** Only after discovery passes, run one read-only check using a native `holyagent` skill and invoke one `holyagent-*` specialist profile by its exact native name. Report both results separately.

## Personal account: prepare the existing environment

Use the [JavaScript installer](../../scripts/codex-cloud-install.mjs) instead of the one-line route when you want a structured `install-receipt.json` (`holyagent-codex-cloud-install/v2`) and `HolyAgent evidence` log lines.

1. Open **Settings → Codex Cloud → Environments → Edit** on your personal environment. Leave repositories, sharing, network settings, credentials, and **Start skill** unchanged ([OpenAI's cloud environment guide](https://learn.chatgpt.com/docs/environments/cloud-environments#customize-installation-and-startup)).
2. Append the complete [codex-cloud-install.mjs](../../scripts/codex-cloud-install.mjs) file to the **Install script**:

   ```sh
   HOLYAGENT_CLOUD_VERSION=latest node --input-type=module <<'HOLYAGENT_INSTALL'
   throw new Error("Replace this line with the complete linked JavaScript installer.")
   HOLYAGENT_INSTALL
   ```

   Use `latest` for stable releases, `next` or `dev` only to test prereleases, or an exact approved version.

3. Optional environment variables on that same command line:
   - `HOLYAGENT_CLOUD_LINK_TASK_BIN=1`: place managed `holyagent` and `holyagent-cli` launchers in `$HOME/.local/bin` when that folder is already on the initial task `PATH`, without editing shell profiles or `PATH`.
   - `HOLYAGENT_CLOUD_CONFIGURE_CODEX=1`: run [profile provisioning](#provision-the-effective-managed-profile) once the platform confirms the startup `CODEX_HOME`.
4. Run the script and verify the log and `install-receipt.json` (version, manager, bin directory, both absolute launcher paths, and the anonymous `ctx7` check).
5. **Save**, then **Publish** or **Republish** (saving alone does not publish).
6. Start a **new managed task** choosing that published environment by name. Updating an npm tag does not refresh already-published environments automatically; rerun the Install script and republish whenever you want a newer release.

**Requirements:** Node.js 22.13+, a trusted Bun on `PATH`, network access to npm and Context7, and `npm` as a fallback installer (Bun is still required to run HolyAgent). Releases install under `/workspace/.holyagent-cloud/global/releases`.

## Provision the effective managed profile

The one-line setup route configures the profile automatically. With the JavaScript installer, either set `HOLYAGENT_CLOUD_CONFIGURE_CODEX=1` or run provisioning manually with the verified launcher:

```sh
holyagent-cli setup codex cloud --apply --dry-run
holyagent-cli setup codex cloud --apply
```

Running `holyagent-cli setup codex cloud` (or `--instructions`) prints the steps without writing. `--apply` requires an explicit `CODEX_HOME`, verifies Codex's marketplace and plugin commands, configures the profile, and reports `profile-configured` with `cloudActivation: unverified`.

**Why activation remains unverified:** a shell's `PATH` and `CODEX_HOME` do not prove which profile Codex Cloud's pre-launch runtime actually reads ([Cloud limitations](https://learn.chatgpt.com/docs/environments/cloud-environments#current-limitations)). To compare a launcher-reported directory against the Install run's `profileId` hash without installing or writing, run `node <installer-file> --profile-id <absolute-directory>`.

### Evidence events

Keep the `HolyAgent evidence` lines from the Install log (they never contain raw output, queries, proxy addresses, or credentials):

- `profile-resolution`: `selected`, `not-requested`, or `refused` (runs before network checks).
- `context7-anonymous`: `ctx7` version, public endpoint, and lookup results.
- `install-receipt`: `not-verified` if any check failed (do not publish).
- `profile-apply`: `configured`, `not-run`, or `unverified`.

## Retesting and unpublished candidates

Propose a fresh managed task only after publishing a concrete change, using an authorized repository that does not itself contain HolyAgent's skills.

To test an unpublished commit SHA in a **separate disposable environment** (never your Default Cloud environment):

```sh
set -eu
candidate=REPLACE_WITH_FULL_REVIEWED_COMMIT_SHA
checkout="$(mktemp -d)"
trap 'rm -rf -- "$checkout"' EXIT
git -C "$checkout" init -q
GIT_TERMINAL_PROMPT=0 git -c credential.helper= -C "$checkout" fetch --depth=1 --no-tags https://github.com/davidbasilefilho/holyagent.git "$candidate"
git -C "$checkout" checkout --detach FETCH_HEAD
node "$checkout/scripts/codex-cloud-prepare-candidate.mjs" --disposable "$candidate"
```

The [candidate helper](../../scripts/codex-cloud-prepare-candidate.mjs) packs the distribution from that exact commit, records its commit SHA and tarball SHA-256 in the receipt, and removes the temporary checkout. Prefix `node` with `HOLYAGENT_CLOUD_CONFIGURE_CODEX=1` or `HOLYAGENT_CLOUD_LINK_TASK_BIN=1` when testing those steps.

## Repository and network notes

- **In the HolyAgent repository itself:** `.agents/skills` (linked to `.claude/skills`) supplies repository-local skills, so testing inside this repository does not prove plugin activation in other repositories.
- **Network access:** do not relax network policies just to make setup pass. Prefer **Enable package manager domains** or specific **Additional allowed domains** over full internet access, and test Context7 inside a task separately from the Install script ([network controls](https://learn.chatgpt.com/docs/environments/cloud-environments#connect-to-services)).
