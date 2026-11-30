# Install HolyAgent with an agent

## Detect the environment first

Before asking a question or running setup, identify the active harness and execution environment from the host's task metadata or UI and the user's stated context. A `codex` binary, a Linux container or a checkout is not evidence that this is a managed Codex Cloud task. Do not inspect credentials or dump environment variables to identify the host.

If this is managed Codex Cloud, take the Cloud route immediately. Ask **zero questions**, even if a native question tool is available. Do not ask which harness or whether to change configuration. Use only the managed Cloud integration. If the Cloud context is plausible but cannot be established safely, report what you could not verify without asking questions or trying local setup.

For a personal account, lead with the [Install script in the existing environment](docs/install/codex-cloud.md#personal-account-prepare-the-existing-environment). Give the environment owner the steps to test, save, republish and verify a new task. Preserve the existing **Start skill** and other settings. The Install script does not require a ZIP or workspace admin. Its bootstrap installs `holyagent` globally for the environment, with Bun first and npm as fallback. In the installed CLI, `holyagent-cli setup codex cloud` prints instructions. When the environment supplies the profile used by managed startup, `holyagent-cli setup codex cloud --apply` configures that `CODEX_HOME` non-interactively from the Install script. Neither step proves activation. Report package installation, profile configuration, and native discovery and use separately.

## Choose one route

| Environment or target                       | Guide                                              | Questions               |
| ------------------------------------------- | -------------------------------------------------- | ----------------------- |
| Managed Codex Cloud task                    | [Managed Codex Cloud](docs/install/codex-cloud.md) | None                    |
| T3 Code with the Pi backend                 | [T3 Code and Pi](docs/install/t3-pi.md)            | As needed outside Cloud |
| Native Codex process you can start yourself | [Native Codex](docs/install/codex-native.md)       | As needed outside Cloud |
| Standalone Claude Code                      | [Claude Code](docs/install/claude-code.md)         | As needed outside Cloud |

Outside managed Cloud, ask which harness to install for if the user has not already chosen one. Then ask whether setup may change its relevant configuration, unless the user already gave that instruction. Name the affected scope or profile and any required registration. Use the native question tool when available. Otherwise ask one question per reply and wait for the answer before asking another. Keep existing settings unless the user authorizes a change. If preserving them prevents registration or activation, report the missing step rather than writing defaults anyway.

Read only the matching guide. Use the explicitly named setup target, never bare `holyagent setup`, which can select Pi. Reuse a compatible installed build or use the user's chosen published version or channel. Do not silently switch to a preview. If a command is missing from that build, report the version and use its matching documentation. Do not edit the project's `AGENTS.md` for installation.

Report what you checked separately: package or artifact, registration, activation in the chosen harness, and any runtime feature actually exercised. A dry run, package version or setup receipt only verifies that step.
