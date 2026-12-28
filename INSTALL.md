# Install HolyAgent with an agent

Follow this file, and the guides it links, from the GitHub release of the version you install.

## Follow one channel

- **Use the repository on GitHub, never a local checkout.** The source is `https://github.com/davidbasilefilho/holyagent` at the tag `holyagent-VERSION`, where `VERSION` is the channel's current release (or the exact version the person asked for), whose guides you read. A checkout in the working directory is the person's project, not an installation source.
- **Pick the channel before the version.** Use the channel or exact version the person asked for: `latest` (the stable release), `next` (the coming release, while it is being finished), `dev` (the one after it, still in development) or a version such as `0.5.1`. If they gave none, ask which, recommending `latest`, through the host's question tool. In managed Codex Cloud, ask nothing and use `latest`.
- **Follow the channel; read the guides of its current release.** A channel is followed, not frozen: install and configure `holyagent@CHANNEL` itself (`latest`, `next` or `dev`), in every setup line, plugin source and command that names a release, so each later release on that channel reaches the person without an edit. Resolve the channel's current release once with `npm view holyagent@CHANNEL version` (or the same tag at the [public npm dist-tags](https://registry.npmjs.org/-/package/holyagent/dist-tags) when the npm CLI cannot query it) and keep it as `VERSION`, only to choose which guides to read. Only an exact version the person asked for is pinned: then `VERSION` is that version and every line names it.
- **Read the guides at that tag.** Confirm the `holyagent-VERSION` tag exists in the [official releases](https://github.com/davidbasilefilho/holyagent/releases). Read this file and every guide below from `https://github.com/davidbasilefilho/holyagent/blob/holyagent-VERSION/`, and fetch no helper or script from another tag or branch. Report a missing tag, document or route; do not borrow instructions from another revision or switch channels.
- **Unpublished Codex Cloud candidate.** Only when the person names one, require the full reviewed commit SHA and use this file, the [managed Codex Cloud guide](docs/install/codex-cloud.md) and any candidate helper from that SHA. Use the guide's unpublished candidate procedure and verify that it prepares the package from that commit, not from an npm channel. If a file or procedure is absent at the SHA, report the gap; do not substitute a release, `latest`, `dev` or a script from another revision.

## Detect the environment first

Before you ask a question or run setup, identify the active harness and execution environment from the host's task metadata or UI and what the person said. A `codex` binary, a Linux container or a checkout is not evidence of a managed Codex Cloud task. Do not inspect credentials or dump environment variables to identify the host.

**Untested; pull requests welcome.** The maintainer has not tested managed Codex Cloud and will not: testing the Codex Cloud setup is not worth losing his mind over. Earlier builds worked in local (native) Codex, which stays supported; only the Cloud route is untested. An agent following the Cloud route proceeds and reports that it is untested.

If this is managed Codex Cloud, take the Cloud route immediately. Ask **zero questions**, even if a native question tool is available: not which harness, not the channel, not whether to change configuration. Use only the managed Cloud integration. If the Cloud context is plausible but you cannot establish it safely, report what you could not verify, without asking questions or trying local setup.

The shortest Cloud route is [one line in the environment's Install script](docs/install/codex-cloud.md#the-setup-script-line), which runs `setup codex --cloud` and does not fail on a failed step. For a personal account, use the [Install script in the existing environment](docs/install/codex-cloud.md#personal-account-prepare-the-existing-environment). Give the environment owner these steps:

1. Add the one setup line, or the full HolyAgent installer, to the **Install script** of the personal Cloud environment, and choose the package channel as the guide describes. Check the preparation log and receipt.
2. Save and publish or republish the prepared environment. Keep its existing sharing, access and **Start skill** settings.
3. Verify the CLI, native skill discovery and a named HolyAgent role in a new managed task that uses that environment. Installing the package or writing a profile does not prove the task loaded it.

The bootstrap installs `holyagent` globally for the environment, with Bun first and npm as fallback. In the installed CLI, `holyagent-cli setup codex cloud` prints instructions, and `holyagent-cli setup codex cloud --apply` configures the `CODEX_HOME` the environment supplies, non-interactively. Neither step proves activation. Report package installation, profile configuration, and native discovery and use separately.

## Choose the integrations and options

Outside managed Codex Cloud, ask these through the host's question tool, one decision at a time, with a recommended option first. Use what the person already said instead of asking again, and name it in your report.

1. **Integrations.** Ask which to set up: Claude Code, T3 Code with Pi, native Codex, Antigravity CLI. Allow several.
2. **Setup options.** For each chosen integration, ask only the decisions its guide names and the person has not made:
   - the settings scope (Claude Code: `user`, `project` or `local`; recommend `user`);
   - telemetry: whether to record HolyAgent's own runs, where to share the records, and background sync (`--telemetry`, `--telemetry-remote`, `--telemetry-autosync`);
   - for T3 Code with Pi: new threads in worktrees, agent device access and [the Pi capabilities](docs/pi/configuration.md#capabilities);
   - when the machine has T3 Code and the integration is not Pi, which of [T3 Code's settings](docs/guide/t3-code.md#t3-codes-own-settings) to write, with none chosen for them;
   - each open question that `holyagent-cli setup status` lists, such as the release channel setup saves for a cloud environment or the optional council. Word each question yourself from what `status` prints: the facts, the flag that answers it and a recommendation.
3. **Authorization.** Ask whether setup may change each chosen integration's configuration, naming the scope or profile and any registration. Keep existing settings unless the person authorizes a change. If keeping them prevents registration or activation, report the missing step; do not write defaults anyway.

## Choose one route

| Environment or target                       | Guide                                              | Questions                    |
| ------------------------------------------- | -------------------------------------------------- | ---------------------------- |
| Managed Codex Cloud task (untested)         | [Managed Codex Cloud](docs/install/codex-cloud.md) | None                         |
| T3 Code with the Pi backend                 | [T3 Code and Pi](docs/install/t3-pi.md)            | The options above            |
| Native Codex process you can start yourself | [Native Codex](docs/install/codex-native.md)       | The options above            |
| Antigravity CLI (`agy`)                     | [Antigravity CLI](docs/install/antigravity.md)     | The options above            |
| Claude Code (local or Anthropic-hosted)     | [Claude Code](docs/install/claude-code.md)         | The options above, scope too |

Read only the guides of the integrations the person chose. Use the explicitly named setup target and never bare `holyagent setup`, which can select Pi. Install and configure `holyagent@CHANNEL` (`holyagent@VERSION` only for an exact version the person asked for), or reuse an installed build only when it is the channel's current release. If a command is missing from that build, report the version and use the guide at the same tag. Do not edit the project's `AGENTS.md` for installation.

Report what you checked separately: package or artifact, registration, activation in the chosen harness, and any runtime feature actually exercised. A dry run, package version or setup receipt verifies only that step.
