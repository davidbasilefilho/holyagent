# Install HolyAgent with an agent

Follow this guide, along with the host guides it links to, from the GitHub release tag of the version you are installing.

## Follow one release channel

- **Read from GitHub, not from a local checkout.** The installation source is `https://github.com/davidbasilefilho/holyagent` at the tag `holyagent-VERSION`, where `VERSION` is the channel's current release (or the exact version the person requested). A repository checked out in the current working directory is the person's project, not an installation source.
- **Pick the channel before resolving a version.** Use the channel or exact version the person asked for: `latest` for the stable release, `next` for the release currently being finalized, `dev` for the next release in development, or an exact version such as `0.5.2`. If the person did not choose one, ask using your host's question tool and recommend `latest`. In managed Codex Cloud, ask nothing and use `latest`.
- **Follow the channel rather than freezing it.** Install and configure `holyagent@CHANNEL` (`latest`, `next`, or `dev`) in every setup line, plugin source, and command so future releases on that channel arrive automatically. Resolve its current release once with `npm view holyagent@CHANNEL version` (or the [public npm dist-tags](https://registry.npmjs.org/-/package/holyagent/dist-tags)) to find `VERSION`, solely so you can read the matching guides. Pin an exact version only when the person explicitly asks for one.
- **Read all guides from that exact tag.** Confirm that `holyagent-VERSION` exists in [GitHub Releases](https://github.com/davidbasilefilho/holyagent/releases). Read this file and every linked guide from `https://github.com/davidbasilefilho/holyagent/blob/holyagent-VERSION/`, and never mix scripts or instructions from another tag or branch. If a tag or file is missing, report it instead of guessing.
- **Unpublished Codex Cloud candidate.** Only when the person explicitly names an unpublished commit, require the full reviewed commit SHA and read this file, [Managed Codex Cloud](docs/install/codex-cloud.md), and its candidate helper strictly from that commit. Report any gap instead of substituting an npm channel or another commit.

## Detect the environment first

Before asking questions or running setup, identify the active host and environment from task metadata, UI cues, and the person's request. Never inspect credentials or dump environment variables to figure out where you are running.

**Managed Codex Cloud is experimental and untested.** Pull requests with tests and fixes are welcome, while local native Codex remains supported. If you are inside managed Codex Cloud, follow the Cloud route right away and ask **zero questions**—do not ask about integrations, channels, or options. If Cloud context looks likely but cannot be confirmed safely, report what you could not verify without asking questions or running local setup.

For managed Codex Cloud, give the environment owner these steps using either [the one-line setup script](docs/install/codex-cloud.md#the-setup-script-line) or [the personal-environment installer](docs/install/codex-cloud.md#personal-account-prepare-the-existing-environment):

1. Add the setup line (or the full JavaScript installer) to the personal Cloud environment's **Install script** with the chosen channel, then inspect the log and receipt.
2. Save and publish (or republish) the environment without changing sharing, access, or **Start skill** settings.
3. Start a **new managed task** to verify the CLI, native skill discovery, and a named HolyAgent specialist. Report installation, profile configuration, discovery, and use separately.

## Choose the integrations and options

Outside managed Codex Cloud, use your host's question tool to ask one decision at a time, placing the recommended option first and skipping anything the person already told you:

1. **Integrations:** ask which integrations to set up—Claude Code, T3 Code with Pi, native Codex, and Antigravity CLI (multi-select).
2. **Setup options** for each chosen integration:
   - Settings scope (`user`, `project`, or `local`; recommend `user`).
   - Telemetry recording, sharing remote, and background sync (`--telemetry`, `--telemetry-remote`, and `--telemetry-autosync`).
   - For T3 Code with Pi: whether new threads start in worktrees, whether agents may access simulators and emulators, and which [Pi capabilities](docs/guide/settings.md#pi-capabilities) to enable.
   - When T3 Code is installed alongside a non-Pi integration: which [T3 Code settings](docs/guide/t3-code.md#t3-codes-own-settings) to write, with none preselected.
   - Any open question reported by `holyagent-cli setup status` (such as the cloud release channel or the optional council), stated clearly with the facts, the flag, and a recommendation.
3. **Authorization:** confirm before modifying each integration's configuration, naming the exact scope or profile. Keep existing values unless the person authorizes changing them.

## Choose one route

| Environment or target                       | Guide                                              | Questions                    |
| ------------------------------------------- | -------------------------------------------------- | ---------------------------- |
| Managed Codex Cloud task (untested)         | [Managed Codex Cloud](docs/install/codex-cloud.md) | None                         |
| T3 Code with the Pi backend                 | [T3 Code and Pi](docs/install/t3-pi.md)            | The options above            |
| Native Codex process you can start yourself | [Native Codex](docs/install/codex-native.md)       | The options above            |
| Antigravity CLI (`agy`)                     | [Antigravity CLI](docs/install/antigravity.md)     | The options above            |
| Claude Code (local or Anthropic-hosted)     | [Claude Code](docs/install/claude-code.md)         | The options above, scope too |

Read only the guides for the integrations the person chose. Run the explicit target command (`holyagent setup <target>`) rather than bare `holyagent setup`. Do not edit the project's `AGENTS.md` to install HolyAgent. In your final report, list what you verified separately: package or artifact installation, registration, live activation in the host, and runtime behavior.
