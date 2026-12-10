# Install HolyAgent with an agent

## Keep the installation on one revision

- **HolyAgent checkout.** Start with this local file. Resolve relative links against the file that contains them in this checkout, including its guides, helpers and scripts. Confirm that the package version you install matches those instructions. If the selected published version differs from the checkout, use the selected release's documentation for that package rather than combining revisions.
- **Published package without a checkout.** Use the version explicitly requested or resolve the requested npm channel once to an exact version. If no version or channel was requested, resolve the stable version once with `npm view holyagent@latest version`. If the npm CLI cannot query it, use the [public npm dist-tags](https://registry.npmjs.org/-/package/holyagent/dist-tags) for the same resolution. Confirm the matching `holyagent-VERSION` tag in the [official releases](https://github.com/davidbasilefilho/holyagent/releases). Use `INSTALL.md` from that tag and pin the package to `holyagent@VERSION`. Follow internal links and fetch helpers under that same tag or its exact commit. If the tag predates `INSTALL.md`, only use its own `docs/usage.md#install` for a supported target. Report a missing tag, document or supported route rather than borrowing instructions from a different revision.
- **Unpublished Codex Cloud candidate.** Require the full reviewed commit SHA. Use this file, the [managed Codex Cloud guide](docs/install/codex-cloud.md), and any candidate helper from that SHA. Use the guide's unpublished candidate procedure when that revision provides it. Verify that it prepares the package from that commit, not from an npm channel. If any required file or procedure is absent at the SHA, report the gap. Do not substitute a release, `latest`, `dev`, or a script from another revision.

## Detect the environment first

Before asking a question or running setup, identify the active harness and execution environment from the host's task metadata or UI and the user's stated context. A `codex` binary, a Linux container or a checkout is not evidence that this is a managed Codex Cloud task. Do not inspect credentials or dump environment variables to identify the host.

**Untested; pull requests welcome.** The maintainer has not tested managed Codex Cloud and will not: testing the Codex Cloud setup is not worth losing his mind over. Earlier builds worked in local (native) Codex, which stays supported; only the Cloud route is untested. An agent following the Cloud route proceeds and reports that the route is untested.

If this is managed Codex Cloud, take the Cloud route immediately. Ask **zero questions**, even if a native question tool is available. Do not ask which harness or whether to change configuration. Use only the managed Cloud integration. If the Cloud context is plausible but cannot be established safely, report what you could not verify without asking questions or trying local setup.

The shortest route is one line in the environment's setup script, `(cd ~ && bunx --bun holyagent@<version> setup codex --cloud --non-interactive)` ([details](docs/install/codex-cloud.md#the-setup-script-line)); it is also untested. Or, for a personal account, use the [Install script in the existing environment](docs/install/codex-cloud.md#personal-account-prepare-the-existing-environment). Give the environment owner the steps to test, save, republish and verify a new task. Preserve the existing **Start skill** and other settings. The bootstrap installs `holyagent` globally for the environment, with Bun first and npm as fallback. In the installed CLI, `holyagent-cli setup codex cloud` prints instructions. When the environment supplies the profile used by managed startup, `holyagent-cli setup codex cloud --apply` configures that `CODEX_HOME` non-interactively from the Install script. Neither step proves activation. Report package installation, profile configuration, and native discovery and use separately.

## Choose one route

| Environment or target                       | Guide                                              | Questions               |
| ------------------------------------------- | -------------------------------------------------- | ----------------------- |
| Managed Codex Cloud task (untested)         | [Managed Codex Cloud](docs/install/codex-cloud.md) | None                    |
| T3 Code with the Pi backend                 | [T3 Code and Pi](docs/install/t3-pi.md)            | As needed outside Cloud |
| Native Codex process you can start yourself | [Native Codex](docs/install/codex-native.md)       | As needed outside Cloud |
| Claude Code (local or Anthropic-hosted)     | [Claude Code](docs/install/claude-code.md)         | As needed for scope     |

Outside managed Cloud, ask which harness to install for if the user has not already chosen one. Then ask whether setup may change its relevant configuration, unless the user already gave that instruction. Name the affected scope or profile and any required registration. Use the native question tool when available. Otherwise ask one question per reply and wait for the answer before asking another. Keep existing settings unless the user authorizes a change. If preserving them prevents registration or activation, report the missing step rather than writing defaults anyway.

Read only the matching guide. Use the explicitly named setup target, never bare `holyagent setup`, which can select Pi. Reuse a compatible installed build or use the user's chosen published version or channel. Do not silently switch to a preview. If a command is missing from that build, report the version and use its matching documentation. Do not edit the project's `AGENTS.md` for installation.

Report what you checked separately: package or artifact, registration, activation in the chosen harness, and any runtime feature actually exercised. A dry run, package version or setup receipt only verifies that step.
