# Claude Code

HolyAgent maintains official support for its Claude Code integration. Claude Code itself is built by Anthropic. Use this route for Claude Code locally or in an Anthropic-hosted Claude Code cloud session, not for managed Codex Cloud or the Pi provider in T3 Code.

## Local installation

1. Keep a compatible Claude Code and Bun on PATH. Use Anthropic's [install and update instructions](https://code.claude.com/docs/en/setup) if the host is missing or too old. See [minimum features and versions](../requirements.md#claude-code-version), not the exact version CI happens to test.
2. Choose the intended [Claude scope](../usage.md#install-scopes). For example, use `user` across your projects or `local` only in this repository. Add HolyAgent's marketplace and install the plugin through Claude Code:

   ```sh
   claude plugin marketplace add davidbasilefilho/holyagent
   claude plugin install holyagent@holyagent --scope user
   ```

   This unpinned GitHub marketplace follows the repository's default branch. It does not select an npm dist-tag. Keep a working install and its channel unless the user explicitly chooses to change them. HolyAgent's marketplace is not Anthropic's official marketplace.

3. Setup repairs itself: when ctx7 or a required settings key is missing, SessionStart adds a line and the model loads the `holyagent:setup` skill before your task. It installs ctx7 and merges the missing keys at once, because installing the plugin opted into them, and asks nothing: Claude Code's built-in git instructions stay in force, and the root's rules govern only where the two differ ([usage.md](../usage.md#opinionated-by-design)). To review or undo settings in a scope yourself, run `/holyagent:setup --scope user --dry-run` or `--undo` once the plugin is loaded. If the public HolyAgent CLI is already installed, the equivalent settings preview is:

   ```sh
   holyagent setup claude --scope user --non-interactive --dry-run
   ```

   Omit `--dry-run` only when the scoped changes are authorized. Setup fills missing keys and preserves existing values, including your own `includeGitInstructions`. It takes `--telemetry true|false`, `--telemetry-remote create|<url>|none` and `--telemetry-autosync true|false`, and `/holyagent:setup` asks those three choices once through the question tool ([Telemetry](../telemetry.md#choosing-at-setup)). It does not install the Claude Code plugin or prove that it loaded.

4. To update, use Claude Code's Installed tab to update the plugin or `claude plugin update holyagent@holyagent --scope user` with the original scope. Use its marketplace controls to refresh the listing or opt into auto-update. Start a fresh session when verifying an update. Updating the npm CLI does not update the Claude plugin. [Install scopes and updates](https://code.claude.com/docs/en/plugins/install)

For an explicit local root launch, use `claude --agent holyagent:holyagent` in the selected project after enabling the plugin. Check the startup header. Claude Code deprecates choosing the main agent from a plugin's own settings, so `holyagent setup` writes `agent: "holyagent:holyagent"` to your settings where `agent` is unset; a different agent you chose stays. The plugin keeps its own setting for older hosts and its SessionStart fallback when Claude starts with the default agent. [Run a session as a named agent](https://code.claude.com/docs/en/sub-agents#use-subagents)

## Claude Code in the cloud

Anthropic documents account-level plugin access for its hosted sessions. If the account permits adding a marketplace, add `davidbasilefilho/holyagent` in [Claude plugin settings](https://claude.ai/customize/plugins), enable HolyAgent there, and start a fresh Claude Code cloud session. An existing local or user-scope installation does not carry over. Repository settings may supply documented project configuration where the session reads them, but a settings entry alone is not an installation receipt. Do not change account or organization controls to get around a disallowed marketplace. [Plugins in cloud sessions](https://code.claude.com/docs/en/plugins/install#cloud-session) · [Cloud sessions](https://code.claude.com/docs/en/claude-code-on-the-web)

Use the existing cloud environment's Bun to run the plugin's hooks. A setup script or a project settings file does not by itself enable an account plugin or verify native discovery. Follow the same account marketplace for updates and verify the selected version in a new session.

### The environment's setup script

The plugin cannot set the user settings HolyAgent needs, and a running cloud session cannot change the ones it already read. The claude.ai environment can: its setup script runs as root before Claude Code starts, and the `~/.claude/settings.json` it writes is read by every session started afterwards (measured on 2026-12-07 with Claude Code 2.1.337). In the environment's settings, add this line as the setup script:

```sh
(cd ~ && bunx --bun holyagent@<version> setup claude --cloud --non-interactive)
```

Use the line exactly as the SessionStart notice, `holyagent doctor` and the `/holyagent:setup` skill print it: `<version>` is the release this plugin shipped with, so the environment runs the setup of the plugin it loads and a later release cannot change what runs as root. The `cd ~` in a subshell keeps `bunx` away from a `bunfig.toml` or `.npmrc` in the working directory, which can be a repository checkout whose files could redirect the package registry. `/holyagent:setup --cloud` runs the same setup from inside a session through the plugin's own CLI; the settings it writes apply from the next session. Codex Cloud has its own route ([Managed Codex Cloud](codex-cloud.md)); the two are side by side in [Cloud setup by harness](../setup-surfaces.md#cloud-setup-by-harness).

`--cloud` is chosen automatically when `CLAUDE_CODE_REMOTE=true`. The command never prompts. It writes `attribution`, `subagentPromptCacheTtl`, `agent: "holyagent:holyagent"`, `autoCompactWindow: 400000` and `env.CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: "97"` where they are unset and never over a value you set, and it installs ctx7 and checks anonymous documentation like any other setup. It writes no `extraKnownMarketplaces` or `enabledPlugins`: claude.ai syncs the plugin itself, and a second install from the GitHub marketplace is redundant. Claude Code's git instructions stay in force; append `--git-instructions apply` to drop them, and `--git-instructions keep` is accepted and writes nothing. Telemetry is not set unless you append `--telemetry true|false`, `--telemetry-remote create|<url>|none` or `--telemetry-autosync true|false`; with `create`, a missing or signed-out `gh` prints a `!` line and the run still exits 0 ([Telemetry](../telemetry.md#choosing-at-setup)).

- A session that is already running keeps the settings it started with. Settings written during it, by `holyagent setup` or `holyagent doctor --fix`, apply only to sessions started afterwards.
- While setup is incomplete, the SessionStart notice and `holyagent doctor` say so and name this line. They stop once the settings and ctx7 are in place, and a cloud check does not ask for the plugin entries.
- A setup script that exits non-zero stops the session from starting, so a cloud run (`--cloud`, or any run with `CLAUDE_CODE_REMOTE=true`) reports a failed step with its `!` line and a closing `~ cloud:` note and still exits 0. The other steps run as usual, and a bad command line is still a usage error. Without `--cloud`, outside a cloud session, `setup` exits 1 when any step fails. `holyagent doctor` still fails for what is missing, such as a lacking settings key or a ctx7 that is not installed; it checks that ctx7 is installed, not the documentation lookup.
- Context7's public allowance can run out. The ctx7 step then prints `! ctx7: anonymous ctx7 library lookup failed: the public usage quota was exceeded` (a spent short-term limit reads `the public rate limit was reached`) and the session starts anyway. Run `/holyagent:setup` once the allowance resets to check documentation again. Setup never adds a Context7 API key. If the environment's network blocks the package registry or Context7, add `--skip-ctx7` to leave readiness unverified without trying.

## Standalone skills

A skill that needs no root agent, CLI or HolyAgent state installs on its own, without the root, its hooks, its settings or the rest of HolyAgent. The marketplace groups these skills into one plugin per category:

| Plugin      | Skills                                                                      |
| ----------- | --------------------------------------------------------------------------- |
| `design`    | `web-design`, `mobile-design`, `desktop-design`, `tui-design`, `dev-server` |
| `iteration` | `hillclimb`                                                                 |
| `delivery`  | `babysit`, `user-busy`                                                      |
| `prompting` | `instruction-writing`                                                       |

```sh
claude plugin marketplace add davidbasilefilho/holyagent
claude plugin install design@holyagent --scope user
```

Claude loads each skill by its description, and `/design:web-design` (or `/iteration:hillclimb`, `/delivery:babysit`) invokes one by hand. Install only the categories you want: each installed skill adds its description to every session. The `holyagent` plugin does not need to be installed, and installing it does not install these plugins; the root plugin ships its own copies of the same skills, which keep the orchestration (a design brief goes to the user through the question tool and checks go to specialists, and `hillclimb` records the criteria and baseline on the Intent), while these plugins' copies name no root, specialist, Intent, Assignment or CLI. Only `state-mode` depends on the root's state and is not published on its own. If you installed one of the earlier single-skill plugins (such as `hillclimb@holyagent`), uninstall it with `claude plugin uninstall <name>@holyagent` and install its category instead. The plugin formerly named `optimization` is now `iteration`; install it under the new name. [Which skill is which](../owned-skills.md#standalone-skills)

## Verify the integration

Check the enabled plugin and its version in the host first. Verify that the new session has the HolyAgent root and a named specialist, that a session hook supplies HolyAgent context, and that the root can load an applicable skill such as `babysit` from the installed plugin. Exercise the applicable feature rather than counting files. HolyAgent ships the Claude family's skills as native plugin skills (`skills/<name>/SKILL.md`, loaded through the Skill tool as `holyagent:<name>`) and routes each to the roles that use it. Pi lists the active model family's skills natively through its package, and Codex ships its family's skills as native plugin skills. Packaging checks verify shipped instructions, agents and hooks, not native startup or execution in the hosted service.

If the host cannot show a component or an action is blocked, report the missing evidence without switching harnesses. [Plugin components](https://code.claude.com/docs/en/plugins/overview) · [HolyAgent hooks](../hooks.md)
