# Browser and desktop controls by setup target

An agent can drive a browser, use a browser you are already signed in to, or control your desktop. Those are three separate things, and each app you work in offers different ones. This page says what you get where, how to turn it on, and what setup does and does not touch.

Installing HolyAgent grants none of these permissions. You give them in each app.

| You work in                | Browser                                                                                                                                                                                   | Desktop and devices                                                                                                                                              |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pi in T3 Code              | T3 Preview, the browser inside the app. On a computer with a screen, OpenCode Browse can also use your own browser. You set it up on the **Browser Use** page of setup                    | The official Cua Driver, for visual specialists the root assigns. T3's Device Simulator is separate and needs the SDK on the machine that runs T3                |
| Native Codex CLI           | No in-app browser and no ChatGPT extension. You can register a separate MCP server, such as [OpenCode Browse](https://github.com/anomalyco/browse)                                        | Setup installs the plugin in the Codex profile you chose. It does not set up the desktop app's Computer Use or change its permissions                            |
| ChatGPT desktop with Codex | **Codex In-App Browser**, through `@Browser`, with a profile of its own. The **ChatGPT browser extension** connects a profile you already use, and is a separate choice                   | **Computer Use** belongs to the desktop app. Turn it on in the app's Settings or plugin prompts, then grant the system and per-app permissions there             |
| Claude Code CLI            | Claude in Chrome, from Anthropic: `claude --chrome` for one session, or `/chrome` to manage it. [OpenCode Browse](https://github.com/anomalyco/browse) is a separate, optional MCP server | Anthropic documents `computer-use` in the CLI for macOS only. Turn it on per project in `/mcp` and grant the macOS permissions. HolyAgent does not do it for you |
| Claude Code desktop        | The Browser pane, with a clean profile. Claude in Chrome can use your existing one                                                                                                        | Documented for macOS and Windows. Manage it in the app                                                                                                           |

Each vendor's guide says where its own approvals apply: [Codex browser](https://learn.chatgpt.com/docs/browser), [ChatGPT browser extension](https://learn.chatgpt.com/docs/chrome-extension), [Codex Computer Use](https://developers.openai.com/codex/computer-use), [Claude in Chrome](https://code.claude.com/docs/en/chrome), [Claude Computer Use](https://code.claude.com/docs/en/computer-use) and [T3 devices](https://github.com/pingdotgg/t3code/blob/main/docs/user/devices.md).

## Turn on a browser for Pi

In setup on a computer with a screen, choose **Configure >** on the `browser-use` row, enable it, and mark the Chromium browsers you want.

The first time, HolyAgent ticks a browser for you only when your system opens both HTTP and HTTPS links with the same compatible one. If the default is missing, different for each or not supported, every box starts empty. Once you have saved a list, even an empty one, that list always wins. Looking for browsers does not open them or change your defaults. To add a portable browser, pass `--browser-executable <absolute-path>`.

HolyAgent asks the system itself: the [current-user association](https://learn.microsoft.com/windows/win32/api/shlwapi/nf-shlwapi-assocquerystringw) on Windows, [Launch Services](https://developer.apple.com/documentation/appkit/nsworkspace) on macOS, and the [XDG settings](https://portland.freedesktop.org/doc/xdg-settings.html) on Linux, with the MIME query as a fallback. Under WSL the command line works, but it does not see the Windows default and does not open a Windows browser.

**Pairing.** OpenCode Browse needs its own extension and one pairing for each browser profile. Pairing starts after you choose Apply and close the setup screen, one at a time, and setup checks the exact CLI version and one fresh connection. Choose **Skip** to leave existing pairings alone. When a pairing is already stored, setup does not start another. A dry run and an unattended run never pair.

A stored pairing does not prove that the browser you picked is connected. Open the extension's Options in that exact profile to check, and run the official pair command only if it is not paired. The relay stores a time and an opaque key, not your profile's folder.

## Turn on a browser for Codex

Run `holyagent setup codex` in a terminal, or choose Codex in `holyagent setup`. The browser choices appear only when it finds a supported ChatGPT desktop installation.

1. Under **ChatGPT browser extension**, use **Open store in** to pick the browser and, when shown, the profile.
2. After you apply and close setup, HolyAgent opens the store page in that browser, unless the extension is already there. Edge uses Microsoft Edge Add-ons; the others use the Chrome Web Store.
3. Choose **Add** and review the permissions.
4. In ChatGPT desktop, confirm **Manage** under **Settings > Computer Use**.

The report says which of these happened: a store page opened, an installation was found, a connection is still pending, or the handoff failed. An opened page does not mean the extension is installed. Dry runs, unattended runs and machines without a screen do not open the store.

OpenAI lists Chrome, Edge, Brave, Opera (without side chat) and Vivaldi for the extension, and the Linux desktop preview documents Chrome. Setup can open the listing in another Chromium browser, such as Helium, but that does not make it supported. What you get also depends on your desktop version, your workspace's policy and the rollout. A feature flag in the Codex CLI does not prove that a desktop connection exists.

## Claude Code settings by surface

| You use                     | How the settings get there                                                                                                                                                                                                                                                                |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Claude Code CLI and desktop | `/holyagent:setup`, or `holyagent setup claude` in a terminal. It never prompts, and it keeps your values except [the root's effort](usage.md#the-roots-effort-and-window). Sessions read the settings when they start                                                                    |
| Claude Code in the cloud    | The claude.ai environment's setup script runs `(cd ~ && bunx --bun holyagent@latest setup claude --cloud --non-interactive) \|\| true` as root before Claude Code starts. New sessions read what it wrote. See [the cloud guide](../install/claude-code.md#the-environments-setup-script) |

Both write [the same keys](usage.md#user-settings), the root agent and the compaction window among them. The cloud leaves out the plugin entries on the `latest` release channel, because claude.ai syncs the plugin itself.

A failed step makes setup exit 1. The cloud script is the exception: it prints the step as a `!` line and exits 0, because a script that fails stops the session from starting. The plugin's doctor still fails for what is missing.

Setup also takes the telemetry choices as flags, on every integration. Where it can ask, it asks them once ([Choosing at setup](telemetry.md#choosing-at-setup)).

## Cloud setup by harness

Each tool sets up its own cloud, and none uses another's route.

| Tool              | How it knows it is in the cloud                                                           | What to run                                                                                                                                                                       | Guide                                                                               |
| ----------------- | ----------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Claude Code cloud | Claude Code sets `CLAUDE_CODE_REMOTE=true`. `--cloud` asks for the same outside a session | `setup claude --cloud`, in the environment's setup script. From inside a session, `/holyagent:setup --cloud`, which takes effect in the next one                                  | [Claude Code in the cloud](../install/claude-code.md#the-environments-setup-script) |
| Codex Cloud       | It cannot. OpenAI's pages name no variable or file for it, so setup does not guess        | `setup codex --cloud`, in the environment's Install script. It uses `CODEX_HOME`, else `~/.codex`. Untested in a real environment; pull requests with tests and fixes are welcome | [Managed Codex Cloud](../install/codex-cloud.md#the-setup-script-line)              |
| Pi                | Pi has no cloud. Its steps are skipped in a claude.ai session                             | Nothing                                                                                                                                                                           | [Pi installation](../pi/installation.md)                                            |

Both lines follow the [release channel](../install/claude-code.md#the-release-channel) you chose, `latest` by default, and run from your home folder. That matters because `bunx` reads `bunfig.toml` and `.npmrc` from the current folder, which could be a repository. A step that fails prints a `!` line and a `~ cloud:` note and exits 0. Only the Claude Code line ends in `|| true`.

Codex Cloud has an older route too: `holyagent-cli setup codex cloud --apply` in the Install script, after the installer has checked the CLI (`HOLYAGENT_CLOUD_CONFIGURE_CODEX=1` runs it). It needs `CODEX_HOME`, reports `cloudActivation: unverified`, and is untested as well.

## What turning an integration off takes back

`holyagent settings set <integration>.enable false` turns an integration off and removes what setup wrote for it ([how to do it](usage.md#turning-an-integration-off)). A value goes only when setup recorded it and it has not changed since. Everything else stays, with a `~` line.

What the integrations share always stays: the `holyagent` command, `ctx7`, the state branch, and the telemetry repository and records.

### Claude Code

**Goes:** from your user settings, `attribution`, `agent`, `includeGitInstructions`, `cleanupPeriodDays`, `subagentPromptCacheTtl`, the compaction keys, the `effortLevel` of each model, `extraKnownMarketplaces.holyagent` and `enabledPlugins["holyagent@holyagent"]`. The same keys go from the current project's `.claude/settings.local.json` when setup recorded them there.

**Stays:**

- Keys you changed, and keys setup has no record of.
- The plugin itself. Remove it with `claude plugin uninstall holyagent@holyagent`.
- The project's shared `.claude/settings.json`. Take its keys back with `holyagent setup claude --undo --scope project`.

### Pi

**Goes:** the packages setup installed, with `pi remove npm:<name>` through the verified `pi`, and the Pi tool settings and T3 Code settings setup recorded.

**Stays:**

- A package you moved to another version, and a HolyAgent package an earlier setup installed without recording it.
- The `pi.features` and `pi.providers` you chose, device toolchains, the Browse pairing and its selection file, and `.holyagent-package.*.bak` backups.
- All packages, when there is no verified `pi` or when undoing the Pi tool settings failed.
- A project's `.pi` that is a symlink, which is refused with a `!` line.

### Codex

**Goes:** the files in the profile's setup receipt (`holyagent/setup-v1.json`) that have not changed: `AGENTS.md`, or only HolyAgent's block when setup added it to your own text, `agents/holyagent-*.toml`, `holyagent/marketplace/**`, the root-only catalog and the receipt.

**Stays:**

- A file you changed, and a folder setup did not create, `agents/` included.
- An `AGENTS.md` that setup left as yours. One with HolyAgent's markers and no record of the block, as an older version could leave, also stays, with a `~` line.
- Everything in `config.toml`: the `HOLYAGENT_HOST` entry, the `holyagent-local` marketplace and the plugin. Setup does not record those. Remove the plugin and marketplace with Codex's own commands, then turn Codex off again so the marketplace files go too.
- The plugin cache and `setup-backups`.
- A whole profile that has no receipt.

## When setup finds a conflict

If something is in the way that setup can safely replace, the interactive screen lists it before it applies anything. **Apply and replace conflicts** is preselected, but nothing is replaced until you confirm. **Keep current files** shows which parts will be skipped, and you can still apply the rest or cancel. If a file changes after you reviewed it, review again.

### Pi packages

If you run setup through `bunx` from a channel, it saves the channel (`npm:holyagent@dev` or `npm:holyagent@latest`), and the report shows it apart from the version it resolved to. Follow it with `pi update npm:holyagent`; it does not update by itself. An exact version from an earlier install stays exact.

A replacement keeps your filters and saves the old registration as `.holyagent-package.*.bak`, next to the settings file of that scope. The backup holds that one entry, not the whole file.

To go back, find the new `source` in Pi's `packages` array and replace just that entry with `entry` from the backup. Check first for later edits or duplicates.

If the installation fails and only the old entry disappeared, setup puts the entry back without reinstalling or checking its files. If the list changed in other ways too, setup leaves it as it found it and keeps the backup.

### Codex files

Setup replaces only the root file and agent files it can prove are its own, where nothing but the instructions changed. It reports a backup for each under `CODEX_HOME/holyagent/setup-backups`. To go back, copy the backup over the file after you check for newer edits.

Earlier versions wrote one file per role, such as `agents/holyagent-reviewer-code.toml`. Setup removes each one that is as it wrote it, and keeps one you changed. For both it names the file that replaced it.

If setup fails or is stopped partway, run it again. The old agent files are removed only at the end, and the setup receipt already names the new ones, so [turning Codex off](#codex) removes the agent files of both versions.

It does not replace files it does not own, settings, policy options or anything you opted out of. If your changes affect those, keep the files or choose a separate profile.

## What was checked

On 26 November 2026 the official stable releases were [Codex CLI 0.172.0](https://github.com/openai/codex/releases/tag/rust-v0.172.0), [Claude Code 2.1.332](https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.332) and [OpenCode Browse 0.1.5](https://www.npmjs.com/package/@opencode/browse/v/0.1.5). The desktop changelog listed [Codex app 26.1120](https://learn.chatgpt.com/docs/changelog) on 23 November. CLI versions and MCP commands were checked with the Linux binaries. The desktop rows come from the vendors' documentation and local detection, not from a test in a signed-in desktop app.

HolyAgent's predecessors drew the same lines. The [HolyCodex 0.16.12 installer](https://github.com/davidbasilefilho/holycodex/blob/a56aa726c39347e610d1e2430ac49ab4ef62aad6/packages/cli/src/installer.ts#L148-L189) left `browser@openai-bundled` to the desktop app, and its [optional selections](https://github.com/davidbasilefilho/holycodex/blob/a56aa726c39347e610d1e2430ac49ab4ef62aad6/docs/CONFIGURATION.md#optional-capabilities) kept desktop control separate. The [HolyClaude plugin](https://github.com/davidbasilefilho/holyclaude/tree/bb3fe56e00425e99746650b002a73241bcd37f51/plugin) installed no browser or computer-use tools, and its [root instructions](https://github.com/davidbasilefilho/holyclaude/blob/bb3fe56e00425e99746650b002a73241bcd37f51/plugin/agents/holyclaude.md#L153) used the T3 preview and native computer tools only when they were there.
