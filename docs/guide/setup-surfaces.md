# Browser and desktop controls by setup target

Driving a clean browser, connecting to a browser you are already signed in to, and controlling your desktop are three separate capabilities, and each coding host handles them differently. Installing HolyAgent never grants operating system or browser permissions—you grant those directly inside each app.

| Host                       | Browser automation                                                                                                                 | Desktop and mobile devices                                                                         |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Pi in T3 Code              | T3 Preview inside the app; [OpenCode Browse](screen.md#connect-your-browser-opencode-browse) for your signed-in browser on desktop | Official Cua Driver for visual specialists; T3 Device Simulator ([devices](../install/devices.md)) |
| Native Codex CLI           | No built-in browser; you can add an MCP server such as [OpenCode Browse](https://github.com/anomalyco/browse)                      | Setup configures the Codex profile only; does not configure desktop Computer Use                   |
| ChatGPT desktop with Codex | **Codex In-App Browser** (`@Browser`) and a separate **ChatGPT browser extension** for existing profiles                           | **Computer Use** managed in ChatGPT desktop **Settings → Computer Use**                            |
| Claude Code CLI            | Claude in Chrome (`claude --chrome` or `/chrome`), plus any external MCP servers you add                                           | `computer-use` documented for macOS via `/mcp`; HolyAgent does not configure it                    |
| Claude Code desktop        | Built-in Browser pane (clean profile) plus optional Claude in Chrome                                                               | Managed inside the desktop app (macOS)                                                             |

Vendor documentation: [Codex browser](https://learn.chatgpt.com/docs/browser), [ChatGPT browser extension](https://learn.chatgpt.com/docs/chrome-extension), [Codex Computer Use](https://developers.openai.com/codex/computer-use), [Claude in Chrome](https://code.claude.com/docs/en/chrome), [Claude Computer Use](https://code.claude.com/docs/en/computer-use), and [T3 devices](https://github.com/pingdotgg/t3code/blob/main/docs/user/devices.md).

## Setting up browser control in Pi and Codex

- **Pi (`holyagent setup pi`):** where the system gives agents [a screen of their own](screen.md#a-screen-the-system-gives), Pi uses that one and setup offers no browser or desktop control. On another desktop machine, open **browser-use** in setup to enable it and select your Chromium browser (defaults to your system default Chromium browser when HTTP and HTTPS match; pass `--browser-executable <path>` for a portable browser). OpenCode Browse pairs after you apply and close the screen; existing pairings are preserved, and dry-run, non-interactive, or WSL runs never open browser windows ([Giving a specialist a screen](screen.md)).
- **Codex (`holyagent setup codex`):** when ChatGPT desktop is detected on a desktop machine, choose **ChatGPT browser extension → Open store in** to open the Chrome Web Store or Edge Add-ons after applying, then confirm **Manage** in ChatGPT desktop **Settings → Computer Use**.

## Cloud setup commands by host

| Host              | How cloud is detected                  | Cloud setup command                                                                      | Guide                                                                               |
| ----------------- | -------------------------------------- | ---------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Claude Code cloud | `CLAUDE_CODE_REMOTE=true` or `--cloud` | `(cd ~ && bunx --bun holyagent@latest setup claude --cloud --non-interactive) \|\| true` | [Claude Code in the cloud](../install/claude-code.md#the-environments-setup-script) |
| Codex Cloud       | None (pass `--cloud` explicitly)       | `(cd ~ && bunx --bun holyagent@latest setup codex --cloud --non-interactive)` (untested) | [Managed Codex Cloud](../install/codex-cloud.md#the-setup-script-line)              |
| Pi                | No cloud target (skipped in claude.ai) | None                                                                                     | [T3 Code with Pi](../install/t3-pi.md)                                              |

Both cloud commands follow your saved [release channel](../install/claude-code.md#the-release-channel) (`latest` by default), start from `~` so repository configs cannot affect `bunx`, and exit 0 on individual step failures so containers still finish building.

## What turning an integration off takes back

Running `holyagent settings set <integration>.enable false` turns that integration off and removes only the unchanged settings or files that setup recorded writing. Shared tools (`holyagent`, `ctx7`, your state branch, and your telemetry repository) always stay.

- **Claude Code:** removes unchanged setup keys from your user settings and the current repo's `.claude/settings.local.json` (`attribution`, `agent`, `includeGitInstructions`, `cleanupPeriodDays`, `subagentPromptCacheTtl`, compaction keys, per-model `effortLevel`, and marketplace/plugin keys setup added). Keeps any key you edited, leaves the plugin itself installed (`claude plugin uninstall holyagent@holyagent` removes it), and leaves shared `.claude/settings.json` alone (use `holyagent setup claude --undo --scope project` to undo that).
- **Pi:** removes unchanged packages installed by setup (via `pi remove`), Pi tool settings, and T3 Code settings. Keeps edited values, packages whose version you changed, your `pi.features` and `pi.providers` config, device toolchains, OpenCode Browse pairings, and `.holyagent-package.*.bak` backup files.
- **Codex:** removes unchanged files written by setup (`AGENTS.md` or HolyAgent's marked block, `agents/holyagent-*.toml`, the root-only catalog, `holyagent/marketplace/**`, the setup receipt, and HolyAgent's `developer_instructions` in `config.toml` when `AGENTS.md` is a link). Leaves the rest of `config.toml` (`HOLYAGENT_HOST`), `holyagent-local`, and the plugin until you remove them through Codex's plugin commands and run `codex.enable false` once more.
- **Antigravity (`agy`):** removes unchanged plugin files from `~/.gemini` and any T3 Code folders setup wrote, keeping your own permission rules.

## How setup handles existing conflicts

Interactive setup shows replaceable conflicts before writing anything, letting you choose between **Apply and replace conflicts** and **Keep current files**:

- **Pi packages:** backs up replaced package entries to `.holyagent-package.*.bak` next to `settings.json`, preserves package filters, and rolls back cleanly if an install fails. Channel installs (such as `npm:holyagent@dev`) stay on their channel tag.
- **Codex files:** backs up conflicting HolyAgent root and agent files under `CODEX_HOME/holyagent/setup-backups`.
