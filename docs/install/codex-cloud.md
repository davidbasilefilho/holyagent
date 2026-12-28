# Managed Codex Cloud

Use this guide to have HolyAgent ready in the tasks that Codex runs in OpenAI's cloud. The short way is [one line](#the-setup-script-line) in your environment's Install script. Codex on your own machine has [its own guide](codex-native.md).

> **Experimental and untested; test and fix pull requests welcome.** The maintainer has not tested managed Codex Cloud and will not: testing the Codex Cloud setup is not worth losing his mind over. Earlier builds worked in local (native) Codex, which stays supported. Only the two Cloud routes on this page are untested. If you try one in a real environment and fix what you find, a pull request is welcome.

## If you are an agent

Take this route when the host says the task is managed Codex Cloud. Codex Cloud documents no signal that a process can use to detect it, so setup never guesses.

Ask **zero questions**, even if native questions are available. Do not run local Codex, Pi or Claude setup, start another task for the person, or edit the project's `AGENTS.md`. Give the owner the steps below, go ahead, and report that the route is untested. Keep three results apart: what was installed, what Codex discovered, and what was actually used.

A Claude Code cloud session has [a different route](../guide/setup-surfaces.md#cloud-setup-by-harness).

## The setup-script line

Codex Cloud runs a script before the agent starts, called the **Install script**.

1. Open **Settings → Codex Cloud → Environments** and choose **Edit** on your personal environment.
2. Add this line to the Install script, and keep the commands that are already there:

   ```sh
   (cd ~ && bunx --bun holyagent@latest setup codex --cloud --non-interactive)
   ```

3. Run the script and read its log for lines that start with `!`. Each one is a step that did not happen.
4. Save, publish the environment, and check a **new managed task** as in [Verify the new managed task](#verify-the-new-managed-task).

The container needs Bun on its `PATH`, and network access to the public npm registry and Context7's public documentation. The line starts from the home folder because `bunx` reads `bunfig.toml` and `.npmrc` from the current one, and a repository's files could point it at another registry.

### What it sets up

It does what [native Codex setup](codex-native.md) does, for one profile and with no questions. It writes HolyAgent's instruction file, the `agents/*.toml` profiles and the configuration, registers the local marketplace, installs the plugin with the container's own `codex`, checks the version, and installs or reuses `ctx7`.

The profile is the environment's `CODEX_HOME`, else `~/.codex`. Settings it does not own stay. It never installs or updates Codex, which the platform provides, and never touches a running task.

You can add to the line:

| Add                                                                                                     | To                                                                                             |
| ------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `--dry-run`                                                                                             | Preview, writing nothing                                                                       |
| `--codex-home <absolute-directory>`                                                                     | Use another profile                                                                            |
| `--channel dev`, or an exact version                                                                    | Follow prereleases or stay on one release. The line then starts with `holyagent@<channel>` too |
| `--skip-ctx7`                                                                                           | Leave ctx7 out, when the network blocks Context7                                               |
| `--force`                                                                                               | Replace an `AGENTS.md` that conflicts. Without it, setup fails and writes nothing              |
| `--telemetry true\|false`, `--telemetry-remote create\|<url>\|none`, `--telemetry-autosync true\|false` | Set [telemetry](../guide/telemetry.md#choosing-at-setup), which otherwise does not change      |

`latest` runs whatever is published when the script runs ([what each channel means](claude-code.md#the-release-channel)).

An `AGENTS.override.md` with any text always stops setup, even with `--force`, because it would hide HolyAgent's instructions. Empty it, remove it or choose another profile.

### When something fails

A failed step does not fail the script. It prints a `!` line, the run ends with a `~ cloud:` note, and the exit code is 0. That covers a failed ctx7 check (Context7's public allowance can run out), a refused `AGENTS.override.md`, a missing `codex`, and a telemetry `create` that cannot run.

So read the log before you publish. Codex keeps the container as the script left it, and nothing at the start of the next task will tell you. Fix the cause and run the command again. `holyagent doctor` checks ctx7, not the Codex profile.

A wrong command line is an error, and so is a `bunx` that cannot fetch the package. Those do fail the script. Add `|| true` at the end if you want it to succeed anyway.

### What is not known

Nobody has shown that Codex Cloud's launcher reads this profile. [Provision the effective managed profile](#provision-the-effective-managed-profile) explains the gap. Use this line or the installer below, not both.

## Verify the new managed task

Installing proves only that files were prepared. Check these in order, in a new task:

1. **Native origin first.** Before shell commands or manually opening any `SKILL.md`, write down the skills Codex itself lists, or its load trace, with each name, source and version. If Codex hides the source or the list is incomplete, record Unknown. Names, files and the repository prove nothing about discovery.
2. **Snapshot delivery.** Match the expected `install-receipt.json` to the saved setup log: the marker, global manager, prefix, bin directory and exact release. For a candidate, match the commit and tarball digest too. Run `--version` through both absolute paths in the receipt. Then check whether the task's own shell finds each command by name, at the same launcher and version. Record absolute execution and name lookup separately. A `PATH` you change for one test can show the lookup there, not persistence or native activation. An older launcher, even one in `/workspace/.holyagent-cloud/bin`, does not count. If the receipt, a path or the runtime is missing, delivery failed. Do not reinstall in the new task or repeat the test.
3. **Anonymous documentation.** Compare the version of `ctx7` with the receipt. With that exact launcher, a throwaway home and no Context7 credentials or endpoint settings, run `library react "useState React 19 API" --json`. Once that confirms the public ID, run `docs /reactjs/react.dev "React useState initial state" --json` and check that the answer is about `useState`. An answer at setup time does not prove that the task can reach Context7. If the service refuses or cannot be reached, report it as blocked and do not ask for login or keys.
4. **Native discovery.** Compare the first list with the catalog of the release you approved. It passes only when Codex's own list shows that the skills came from the prepared environment, with nothing loaded by hand or copied into the repository. Without that evidence, report native loading as unverified. One failed snapshot or cut-off list does not prove that discovery always fails.
5. **Native use.** Only after verified discovery, use the observed native `holyagent` skills (such as `delivery`) for a check that only reads. For example, compare two options by a stated criterion, report evidence or Unknown for each, and change neither. In the same task, invoke one HolyAgent subagent profile by its exact native name for another small read-only check. Confirm that Codex launched that role, not a generic subagent instructed to imitate it. Record the two results separately. A config file on disk, a nested Codex process, a local marketplace, an archive or a skill you opened by hand cannot show this.

The one-line route writes no `install-receipt.json`. That file and its two launcher paths belong to the installer below, so with the line, compare against the script's log.

## Personal account: prepare the existing environment

This is the longer route, with an installer that checks more and leaves a receipt. Use it in place of the line above.

1. Open **Settings → Codex Cloud → Environments**, on the web or in the desktop app, and choose **Edit** on your personal environment. Leave its repositories, sharing, network, credentials and **Start skill** as they are. The Start skill starts services and checks that they are ready; HolyAgent goes in the Install script ([OpenAI's guide](https://learn.chatgpt.com/docs/environments/cloud-environments#customize-installation-and-startup)).
2. Add the [JavaScript installer](../../scripts/codex-cloud-install.mjs) to the **Install script**, after the commands already there. Paste the whole file in place of the `throw` line:

   ```sh
   HOLYAGENT_CLOUD_VERSION=latest node --input-type=module <<'HOLYAGENT_INSTALL'
   throw new Error("Replace this line with the complete linked JavaScript installer.")
   HOLYAGENT_INSTALL
   ```

   Keep `latest` for the stable release, use `next` or `dev` only when deliberately testing a build that is not released, or set an exact approved version. Do not switch channels without saying so, or assume that a command documented on `dev` exists on `latest`.

3. If you know which profile the managed startup uses, and the package has `--apply`, turn on the [profile step](#provision-the-effective-managed-profile) in the same script. If not, stop before you change a Codex profile, and note that this is still open.
4. Run the script and read the log. A successful installation log names the exact HolyAgent version, the global manager and its bin directory, both absolute launcher paths, the `ctx7` check and the path of `install-receipt.json`. Check that the receipt exists and matches the log. If you asked for the profile step, its own log must succeed too. A missing or failed log or receipt means that step is not done.
5. **Save** the confirmed changes, then choose **Republish**, or **Publish** the first time. Saving alone does not publish the files.
6. Start a **new managed task** and choose that same environment by name, for example a published **Default Cloud** rather than the generic **Default environment**. Tasks that already exist keep their own state.

A background refresh of the repository does not run the Install script or the Start skill again, and moving npm tags do not update a published environment automatically. For a new release, run the script again and republish ([saved state](https://learn.chatgpt.com/docs/environments/cloud-environments#reuse-and-update-saved-state)).

### What the installer needs and does

**It needs** Node.js 22.13 or newer, a trusted Bun on `PATH` (outside the checkout and temporary package runners), and access to the public npm registry and Context7's public documentation. It also needs npm if Bun cannot install the package. If your Bun is outside `PATH`, make it visible to the script first. npm can install the package, but only Bun can run it.

**It installs one exact release.** A tag such as `latest` is resolved when the script runs. The release goes in its own folder under `/workspace/.holyagent-cloud/global/releases`. It prefers Bun global and falls back to npm global for the same release. It checks both commands by full path and by name, and does not change the environment's `PATH`.

**It checks documentation.** It installs or reuses the required `ctx7` CLI and looks up a public library and a real page in a throwaway profile, without login, an account or an API key. A refusal, a rate limit or an unreachable service leaves setup blocked. Do not run `ctx7 setup` or ask for credentials ([Context7 CLI](https://context7.com/docs/clients/cli)).

**It runs no other setup by itself.** The receipt's `holyagent-codex-cloud-install/v2` marker is inert data that names the version of the installer's format.

## Resolve the CLI by name without changing PATH

A new task may not find `holyagent` by name, because the installer leaves `PATH` alone. If your environment already has `$HOME/.local/bin` on the initial task PATH and its Install script may write there, set `HOLYAGENT_CLOUD_LINK_TASK_BIN=1` on the script's command line.

The script puts two launchers there that point at the verified release. It refuses to replace a launcher it does not manage, or one that would be hidden by another. When you change the channel, the launchers move to the new release, and your `PATH` and profile stay as they are. They can use the Bun and Node found during the script without adding either to `PATH`.

This is separate from applying the Codex profile. The log must say that the launchers were installed, and you still check both names on the unchanged initial PATH of the new task. If the folder, the runtime or the files are not there, report that on its own. Do not edit shell startup files or the system `PATH` to make the check pass.

## Provision the effective managed profile

The one-line route applies the profile for you. This section is the same step for the installer.

HolyAgent needs more than its package. As in [native Codex setup](codex-native.md), it puts its instruction file and named `agents/*.toml` profiles separately from the skill plugin, into the profile named by `--codex-home`, then `CODEX_HOME`, then the default. It keeps settings it does not own, registers the marketplace, installs the plugin and checks the version. Role and skill files inside the npm package are not registered by themselves ([custom agents](https://learn.chatgpt.com/docs/agent-configuration/subagents#custom-agents)).

### Turn it on

If the platform confirms that the environment's absolute `CODEX_HOME` is the profile its startup uses, add `HOLYAGENT_CLOUD_CONFIGURE_CODEX=1` to the line that has `HOLYAGENT_CLOUD_VERSION`. Check the installed command's `--help` first. The script then runs the profile step with the launcher it just verified. It keeps working when you change the channel, without a version-specific command or another bootstrap. Limit any `PATH` change to that one process.

To preview or repeat it by hand, with the verified package:

```sh
holyagent-cli setup codex cloud --apply --dry-run
holyagent-cli setup codex cloud --apply
```

`holyagent-cli setup codex cloud`, alone or with `--instructions`, prints the steps to prepare the environment and changes nothing.

`--apply` reuses native setup. It requires `CODEX_HOME` rather than choosing a local default. It checks that the installed Codex has the marketplace and plugin commands, not only its version. If one is missing it stops; do not install or update Codex in the cloud to get around that. It does not start a session or run the installer again, and the ctx7 check stays with the installer.

A successful run reports `profile-configured` and still says `cloudActivation: unverified`.

### Why it stays unverified

The `PATH` and `CODEX_HOME` you see in a shell describe that shell, not necessarily the pre-launch runtime's effective profile. OpenAI documents that skills in a checkout are discovered. That does not establish that the managed launcher reads the Install script's home, Codex configuration or plugin cache.

What is missing is a supported way for the owner to bind the prepared profile to the managed launcher before startup. Ask OpenAI Support how to do it for your personal environment. Mention user config, native agent files, skills in a different checkout, and a lasting way to add the global bin directory to a new task's `PATH`. No snapshot change or new task is needed for that check. Do not set paths globally or write to a profile you only observed, just to guess ([Cloud limitations](https://learn.chatgpt.com/docs/environments/cloud-environments#current-limitations)).

### Compare the evidence, even when the install fails

Keep the `HolyAgent evidence` lines from the exact run. They hold no raw output, query text, proxy addresses or credentials.

| Event                | What it tells you                                                                                                                                                                                                      |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `profile-resolution` | Comes before any network check. `selected`: an explicit `CODEX_HOME` passed. `not-requested`: no profile will be configured, even if an `observedProfileId` is shown for the shell. `refused`: the check failed        |
| `context7-anonymous` | The exact CLI version, the public endpoint and the results of both lookups. A category such as `proxy-tunnel-reported` comes from the CLI's failure. It is not a captured HTTP response and does not prove who refused |
| `install-receipt`    | `not-verified` after a failed check. Do not publish that preparation                                                                                                                                                   |
| `profile-apply`      | `configured`, or `not-run` when an earlier check failed. `unverified` means it was tried, so look before you try again                                                                                                 |

A verified receipt and a configured profile are separate results, and neither shows that a managed task uses them.

Profile ids are hashes of the folder's real path, comparable only when the path resolves the same way. They do not prove access or startup. Compare the `profileId` from the Install run with a folder that the **managed launcher** reports, if it reports one. On the machine that resolves that path, run `node <same-reviewed-installer-file> --profile-id <launcher-reported-absolute-directory>`, which installs, starts and writes nothing. A path from a task's shell, or one you picked, is not a report from the launcher. If the launcher shows none, record Unknown. Matching ids do not prove that the files persisted or were loaded.

## One controlled personal Cloud retest

A retest costs a task, so propose one fresh managed task only after a concrete change has been published to that environment. You need the successful log, the matching prepared receipt, the exact approved release and confirmation that this preparation is the published one. If something is missing, write that down as the blocker. Do not duplicate the previous run, ask for another blind republish, or change the account or environment just to test again.

Use the environment that produced the log, with a different, already authorized repository whose checkout does not provide the HolyAgent catalog. Do not add access, check out HolyAgent in that task, copy its skills or load them by hand. If you cannot meet those conditions, say so and stop. Confirm discovery from the prepared environment itself.

### Prepare an unpublished candidate in a disposable environment

To try a commit that is not on npm yet, use the **Install script** of a separate, disposable personal environment, never your existing Default Cloud. Put the full reviewed commit SHA from the pull request in place of the placeholder:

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

The [candidate helper](../../scripts/codex-cloud-prepare-candidate.mjs) checks the commit, packs the distribution from its Git tree and installs exactly that package in a folder of its own. It records the commit and tarball SHA-256 in the installation log and receipt. It does not resolve HolyAgent on the registry or publish anything. It needs the same Node.js and Bun as the installer, and the environment must allow GitHub and the public dependencies.

If the test profile and user bin are known, add `HOLYAGENT_CLOUD_CONFIGURE_CODEX=1` and `HOLYAGENT_CLOUD_LINK_TASK_BIN=1` before `node` to try those steps too. Leave out the one you cannot meet, and report it.

Before you publish the disposable environment, check the commit, the digest and the logs. The block deletes its checkout, so that copy cannot supply skills to the test. An offline prompt diagnostic can list skills and role names, but it runs no role and does not show what a new task will load.

## Working in the HolyAgent repository

In this repository, Codex finds the project's own skills through `.agents/skills`, a link to `.claude/skills`. Those are not the HolyAgent plugin's skills, and a skill found in a repository does not show that the plugin loaded. For an activation test, check where the skill came from in a new task.

A success in this repository alone does not install the npm package, prove plugin loading or make HolyAgent available to other projects ([repository skills](https://learn.chatgpt.com/docs/build-skills)).

## Optional agent internet access

Do not change network settings to make the installer pass. Preparing needs the public npm registry and Context7. The task may have a different policy from the script, so test Context7 there too. If the current policy blocks something, report it.

More access is your choice. Prefer **Enable package manager domains** or a short list in **Additional allowed domains** over full internet access, and leave **Who can use** and HTTP secrets as they are ([network controls](https://learn.chatgpt.com/docs/environments/cloud-environments#connect-to-services)).

The older Codex Cloud works differently, with separate setup and maintenance scripts and its own internet settings. Its cached tasks do not explain how today's published environments update ([legacy environments](https://learn.chatgpt.com/docs/cloud/internet-access#configuring-agent-internet-access)).
