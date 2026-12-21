# Managed Codex Cloud

> **Experimental and untested; test and fix pull requests welcome.** The maintainer has not tested managed Codex Cloud and will not: testing the Codex Cloud setup is not worth losing his mind over. Earlier builds worked in local (native) Codex, which stays supported; only the Cloud routes are untested, both the setup-script line below and the installer after it. Testing them in a real Codex Cloud environment and fixing what you find are welcome as pull requests. An agent following a Cloud route proceeds and reports that the route is untested.

Take this route when the host identifies the task as managed Codex Cloud. Codex Cloud documents no signal a process can use to detect it, so setup never infers it: the environment's Install script runs either route below explicitly. A Claude Code cloud session has its own route ([Cloud setup by harness](../guide/setup-surfaces.md#cloud-setup-by-harness)). Ask **zero questions**, even if native questions are available. Do not run local Codex, Pi or Claude setup, start another task on the user's behalf, or edit project `AGENTS.md`. Give the owner the instructions below. Keep installation, native discovery and runtime use as separate results.

## The setup-script line

Like Claude Code's cloud route, this one needs only the script the environment runs before the agent starts, which Codex Cloud calls the **Install script**. In **Settings → Codex Cloud → Environments**, **Edit** the personal environment and add this one line to it, keeping its other commands:

```sh
(cd ~ && bunx --bun holyagent@latest setup codex --cloud --non-interactive)
```

`latest` is the default release channel: the line runs whatever is published under that tag when the container starts. To follow prereleases or stay on one release, choose `dev` or an exact version (`setup --channel latest|dev|<version>` saves the choice, and the line then reads `holyagent@<channel>` and ends its flags with `--channel <channel>`; [what each channel means](claude-code.md#the-release-channel)). The line has no `|| true`, so a `bunx` that never reaches setup fails the script; a failed setup step still exits 0 with a `~ cloud:` note. Read the script's log for `!` lines, since Codex Cloud has no SessionStart hook to report a failure at the next start. The line runs from the home directory in a subshell, because `bunx` reads `bunfig.toml` and `.npmrc` from the working directory, which can be a repository checkout whose files could redirect the package registry. Bun must be on the container's PATH, and the public npm registry and the public Context7 documentation endpoint must be reachable under the environment's policy.

`setup codex --cloud` asks no questions and does what [native Codex setup](codex-native.md) does for one profile: it writes HolyAgent's instruction file, named `agents/*.toml` profiles and configuration, registers the local marketplace, installs the plugin with the container's own `codex` CLI, checks the enabled version, and installs or reuses `ctx7` with an anonymous documentation check (`--skip-ctx7` leaves that out). The profile is the environment's `CODEX_HOME` when it sets one, else Codex's default `~/.codex`; `--codex-home <absolute-directory>` overrides both. Existing settings it does not own are kept. A conflicting `AGENTS.md` fails without writes unless `--force` is given, as in the native setup. A non-empty `AGENTS.override.md` always fails without writes, because it would hide HolyAgent's startup guidance, and `--force` does not lift that: empty or remove the file first, or select another profile with `--codex-home`. It never installs or updates Codex itself (the platform provides it) and never touches a running task. Add `--dry-run` to the command to preview; it writes nothing. Telemetry is not changed unless you append `--telemetry true|false`, `--telemetry-remote create|<url>|none` or `--telemetry-autosync true|false`; a `create` that cannot run (no `gh`, not signed in, name taken) prints a `!` line and the run still exits 0 ([Telemetry](../guide/telemetry.md#choosing-at-setup)).

A failed step does not fail the run. The step prints its `!` line and the run ends with a `~ cloud:` note and exit code 0, so a failing ctx7 check (Context7's public allowance can run out), a refused `AGENTS.override.md` or a missing `codex` cannot fail the Install script. Read the script's log for `!` lines before publishing: each one is a step that did not happen, and Codex caches the container state once the script has run, and the command can be run again after its cause is fixed. `holyagent doctor` checks ctx7 but not the Codex profile. A bad command line is still a usage error, and a failure before setup runs, such as `bunx` failing to fetch the package from a blocked registry, still exits non-zero; end the line with `|| true` if the script should succeed regardless. If the network blocks Context7, add `--skip-ctx7` to leave documentation readiness unverified without trying.

This route does not verify that Codex Cloud's managed launcher reads that profile; see [Provision the effective managed profile](#provision-the-effective-managed-profile). It is also untested in a real Codex Cloud environment. After saving, publish the environment and check a **new managed task** as in [Verify the new managed task](#verify-the-new-managed-task). It stays beside the Install-script installer below until it has been tested; use one of the two, not both.

## Personal account: prepare the existing environment

1. On the web or in the desktop app, open **Settings → Codex Cloud → Environments** and choose **Edit** on the existing personal environment. Keep its repositories, sharing, network, credentials, and **Start skill** as they are. The Start skill is for starting services and checking readiness. Use the Install script to prepare HolyAgent. [Customize installation and startup](https://learn.chatgpt.com/docs/environments/cloud-environments#customize-installation-and-startup)
2. Append the [JavaScript installer](../../scripts/codex-cloud-install.mjs) to the environment's **Install script**, keeping its other commands. Copy the entire linked JavaScript in place of the `throw` line below. The shell only runs the JavaScript. It needs Node.js 22.13 or newer, trusted Bun on PATH outside the checkout and temporary package runners, npm if the Bun global operation fails, and access to the public npm registry and the public Context7 documentation endpoint under the existing policy.

   ```sh
   HOLYAGENT_CLOUD_VERSION=latest node --input-type=module <<'HOLYAGENT_INSTALL'
   throw new Error("Replace this line with the complete linked JavaScript installer.")
   HOLYAGENT_INSTALL
   ```

   Keep `latest` for the stable release, use `dev` only when deliberately testing a development build, or set an exact approved version. The installer resolves a tag to one exact release at preparation time, installs it globally for the environment in a version-specific prefix under `/workspace/.holyagent-cloud/global/releases`, and checks both CLI versions by absolute path and by name on a staged process PATH. It prefers Bun global and falls back to npm global for the same exact release if Bun cannot install it; Bun is still required to execute HolyAgent. It does not change the environment-wide PATH. If a trusted Bun is installed outside PATH, expose it to this Install script process first; npm can install the package but cannot execute the packaged launcher in place of Bun. It installs or reuses the required `ctx7` CLI and checks a public library lookup and real documentation in a disposable profile without login, an account or an API key. A refusal, rate limit or unreachable endpoint leaves setup blocked. Do not run `ctx7 setup` or request credentials. The bootstrap does not invoke another setup by itself. Use the explicit profile mode below when the startup binding is known. Do not silently switch channels or assume a command documented on `dev` exists on `latest`. [Context7 CLI](https://context7.com/docs/clients/cli)

3. If the managed startup profile is known and the package exposes `--apply`, enable the explicit [profile step](#provision-the-effective-managed-profile) in the same Install script. Otherwise stop before changing a Codex profile and record that gate.
4. Run the Install script in the environment setup. Before publishing, check the successful installation log for the exact HolyAgent version, the selected global manager and bin directory, both absolute launcher paths, the verified anonymous `ctx7` check and the path to `install-receipt.json`. Confirm that receipt exists in the prepared filesystem and matches the log. The receipt's `holyagent-codex-cloud-install/v2` marker is inert data identifying this installer protocol. If profile setup was requested, also require the separate successful profile log. A failed or missing log or receipt means the corresponding setup gate is still open. **Save** the confirmed changes, then select **Republish** for an already published environment or **Publish** if it was never published. Select the same named personal environment when starting a **new managed task**, for example a published **Default Cloud** rather than the generic **Default environment**. Saving alone does not publish the prepared files. Existing tasks keep their own state. A background repository refresh does not rerun the Install script or Start skill, and moving npm tags do not update a published environment automatically. To pick up a new release, run preparation again in that environment and republish. [Reuse and update saved state](https://learn.chatgpt.com/docs/environments/cloud-environments#reuse-and-update-saved-state)

## Resolve the CLI by name without changing PATH

If the personal environment already has `$HOME/.local/bin` on the initial task PATH and lets its Install script write there, set `HOLYAGENT_CLOUD_LINK_TASK_BIN=1` on the Install script's command line. The script places two stable launchers there and selects the verified release. It refuses existing unmanaged or shadowing launchers. A channel update changes the selected release, not the user's PATH or profile settings. The launchers can reuse the trusted Bun and Node locations from preparation without exposing either as a new global PATH entry.

This is separate from applying the Codex profile. Require the successful user-launcher log during preparation and still verify both names on the unchanged initial PATH of the new task. If the directory, the runtime, or the files do not persist, report that result separately. Do not change shell startup files or add a system PATH entry to make a verification pass.

## One controlled personal Cloud retest

Propose one fresh managed task only after a concrete change has been published to the named personal environment. Require the successful Install script log, matching prepared receipt, exact approved release, and confirmation that this preparation was published. If the evidence is missing, record that blocker. Do not duplicate the previous run, ask for another blind republish, or change account or environment settings just to retest.

### Prepare an unpublished candidate in a disposable environment

Use the **Install script** in a separate disposable personal environment, never your existing Default Cloud, for a commit that has not reached the registry. Replace the placeholder with the full reviewed commit SHA from the pull request and run this block in the editor:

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

The [candidate helper](../../scripts/codex-cloud-prepare-candidate.mjs) checks the commit, packs the checked-in distribution from its Git tree, and installs that exact npm tarball in a commit-specific prefix. It records the commit and tarball SHA-256 in the installation log and receipt. It does not resolve HolyAgent on the registry or publish anything. The environment's current policy still needs to allow GitHub and anonymous access to the public dependencies. Use the existing Node.js and Bun requirements above.

For a disposable environment whose test profile and user bin are already known, add `HOLYAGENT_CLOUD_CONFIGURE_CODEX=1` and `HOLYAGENT_CLOUD_LINK_TASK_BIN=1` before `node` to exercise those gates too. Omit the corresponding flag if its prerequisite is unknown, and report that gap. Stop in the editor and check the commit, digest and successful preparation logs before publishing the disposable environment. The temporary source checkout is removed by the block and cannot supply skills to the later test. An offline native prompt diagnostic can report the skill inventory and available role names, but it does not run a named role or prove what a new managed task will load.

Use the same named personal environment that produced the preparation logs, with a different, already authorized repository whose checkout does not provide the HolyAgent catalog. Do not add or switch access, check out HolyAgent in that task, copy its skills, or manually load them. If the repo or launcher cannot meet those conditions, report the limitation and stop. Confirm discovery from the prepared environment itself.

## Provision the effective managed profile

The setup-script line above applies this profile in one step. The rest of this section is the installer route's explicit profile step.

On a supported local profile, [native Codex setup](codex-native.md) selects `--codex-home`, then `CODEX_HOME`, then the native default. It stages HolyAgent's instruction file and named `agents/*.toml` profiles separately from the skill plugin. It preserves existing settings it does not own, registers the local marketplace, installs the plugin, and checks the enabled version with the native CLI. The npm package's role and skill files alone are not those registrations. [Custom agent discovery](https://learn.chatgpt.com/docs/agent-configuration/subagents#custom-agents)

From the installed CLI, `holyagent-cli setup codex cloud` or `--instructions` prints the environment preparation steps without changes.

If the platform confirms the environment-supplied absolute `CODEX_HOME` is the profile used by managed startup, add `HOLYAGENT_CLOUD_CONFIGURE_CODEX=1` on the same command line as `HOLYAGENT_CLOUD_VERSION` in the **Install script**. After verifying preparation, the script calls the exact global launcher it just verified. The saved opt-in continues to work on later approved channel updates without a version-specific command or another bootstrap. Scope PATH changes to the child. Check the installed command's `--help` before opting in. Use these commands from the verified package to preview or explicitly rerun profile setup:

```sh
holyagent-cli setup codex cloud --apply --dry-run
holyagent-cli setup codex cloud --apply
```

The apply command reuses native setup. It requires `CODEX_HOME` rather than choosing a local default. It checks the installed Codex CLI's actual marketplace and plugin commands, not just its version banner. It writes the named agents and configuration to the selected profile, preserves other settings and does not install another Codex, start a session or call the global bootstrap again. The bootstrap owns the separate anonymous Context7 check. A successful apply reports `profile-configured` and still reports `cloudActivation: unverified`. A missing native command blocks apply. Do not install or update Codex in Cloud to work around it.

A shell's `PATH` and `CODEX_HOME` describe that shell, not necessarily the pre-launch runtime's effective profile. Cloud documents checkout skill discovery, but does not establish that the managed launcher reads the Install script's home, Codex configuration, or local plugin cache. The missing prerequisite is a supported way for the owner to bind the prepared profile to the managed launcher before startup. Ask OpenAI Support to confirm the supported procedure for this personal environment, including user config, native agent files, skill discovery in a different checkout, and a persistent way to add the global bin directory to a new task's PATH. No snapshot change or new task is needed for that check. Do not set paths globally or write the observed profile just to guess. [Cloud limitations](https://learn.chatgpt.com/docs/environments/cloud-environments#current-limitations)

### Compare profile evidence even when install fails

Keep the `HolyAgent evidence` lines from the exact Install run. The `profile-resolution` event precedes network checks. `selected` means an explicit `CODEX_HOME` passed preflight. `not-requested` means the installer will not configure a profile, even if it reports an `observedProfileId` for the Install shell. `refused` means preflight failed. Profile identifiers are hashes of canonical directory paths, not the directory names or a proof of access or startup. They are comparable only for the same resolved path representation.

Compare the Install `profileId` with a profile directory reported by the **managed launcher**, if that surface exposes it. Run `node <same-reviewed-installer-file> --profile-id <launcher-reported-absolute-directory>` on the host that resolves that path. This mode does not install packages, start Codex, or write files. An ID from a task shell or a manually selected path is not a launcher report. If native startup does not expose its effective directory, mark the comparison Unknown. Matching IDs do not prove the prepared files persisted or were loaded.

The `context7-anonymous` events report the exact CLI version, the intended public endpoint and the results of the library and documentation checks. A category such as `proxy-tunnel-reported` is derived from the CLI failure, not a captured HTTP response or proof of who refused it. The evidence excludes raw subprocess output, query text, proxy addresses and credentials. A failed check leaves the `install-receipt` event `not-verified` and a requested `profile-apply` event `not-run`; do not publish that preparation. A verified package receipt is separate from `profile-apply` being `configured`, and neither verifies managed activation. An attempted apply marked `unverified` warrants inspection before retrying.

## Verify the new managed task

1. **Native origin first.** Before shell commands or manually opening any `SKILL.md`, record the host-native skill inventory or load trace if exposed. Preserve each expected name, source identity and version or revision. If the host hides the source or the inventory is incomplete, record that as Unknown. Do not infer discovery from names, files, or the repository.
2. **Snapshot delivery.** Match the expected `install-receipt.json` to the saved setup log, including the protocol marker, global manager, prefix, bin directory and exact release. For a candidate, also match the commit and tarball digest. Run `--version` using both absolute launcher paths from that receipt. Check whether the unmodified task shell resolves each CLI by name to the expected installer-managed launcher and reports the same version. Record absolute execution and name lookup separately. A PATH change limited to a diagnostic subprocess can prove name lookup there, not persistence or native activation. An older or alternate launcher, even one in `/workspace/.holyagent-cloud/bin`, is not a substitute. If the receipt, paths or runtime are missing, mark delivery as failed. Do not reinstall in the new task or repeat the test. Verified receipt and CLI versions prove preparation only.
3. **Anonymous documentation.** Compare the `ctx7` launcher's `--version` with the receipt. With that exact launcher, a disposable home and no inherited Context7 credentials or endpoint overrides, run `library react "useState React 19 API" --json`, then `docs /reactjs/react.dev "React useState initial state" --json` once the public ID is confirmed. Check for actual documentation about `useState`. A setup-time response does not prove that the task can reach Context7. Report a refused or unreachable public endpoint as blocked and do not ask for login or keys.
4. **Native discovery.** Compare the initial recorded source and version with the expected catalog for the approved release. Automatic discovery passes only when the native inventory proves the skills came from the prepared environment, without manual loading or repository copies. If authoritative native evidence is missing, report native loading as unverified. A failed snapshot or a truncated inventory does not prove native discovery always fails.
5. **Native use.** Only after verified discovery, use the observed native `holyagent` skills (for example `babysit`) for a read-only check. For example, compare two supplied options by a stated criterion, report evidence or Unknown for each, and change neither. In the same managed task, invoke one HolyAgent subagent profile by its exact native name for a bounded read-only check. Verify the host actually launched that custom role, not a generic subagent instructed to imitate it. Record both invocations and results separately. A config file present on disk, a nested Codex process, local marketplace, archive or manually read skill cannot verify this.

## Working in the HolyAgent repository

The checkout shares project-specific skills through `.agents/skills`, a symlink to
`.claude/skills`. It does not expose copies of the HolyAgent plugin skills. For activation tests,
verify the skill origin in a new task; a skill discovered from any repository does not prove
that the plugin loaded. A repository-only success
does not install the npm package, prove plugin loading or make HolyAgent available to other projects. [Repository skills](https://learn.chatgpt.com/docs/build-skills)

## Optional agent internet access

Do not change network settings to make the installer pass. Preparing the snapshot needs access to the public npm registry and Context7 service. Test the Context7 endpoint in the fresh task, where the effective agent policy may differ. If existing policy blocks preparation or runtime, report the unmet requirement. Additional access is a separate operator choice. Prefer **Enable package manager domains** or a narrow list in **Additional allowed domains** over full public internet access. Keep **Who can use** and HTTP secrets unchanged. [Current Cloud network controls](https://learn.chatgpt.com/docs/environments/cloud-environments#connect-to-services)

The legacy Codex Cloud surface uses a separate setup/maintenance-script and agent internet model. Do not use its cached-task behavior to explain how current published environments update. [Legacy environments](https://learn.chatgpt.com/docs/cloud/internet-access#configuring-agent-internet-access)
