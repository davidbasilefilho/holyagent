# HolyAgent in T3 Code

[T3 Code](https://github.com/pingdotgg/t3code) lets you run Claude Code, Codex, Antigravity (`agy`), and Pi side by side in threads, with its own built-in browser, inline HTML visuals, Git worktrees, mobile device simulators, and shared settings. This guide explains what HolyAgent adds inside T3 Code, how it chooses which plan runs a specialist, what settings setup can configure, and what to know when using Pi in T3 Code.

## Set up per host

Install T3 Code and enable your providers inside T3 Code first, then configure HolyAgent for each coding agent you use:

- **Claude Code:** [install the Claude Code plugin](../install/claude-code.md).
- **Codex:** [set up a Codex profile](../install/codex-native.md) and set **CODEX_HOME path** in T3 Code if your profile is not `~/.codex`.
- **Antigravity (`agy`):** after adding your account in T3 Code, run `holyagent setup agy --t3-code true` ([guide](../install/antigravity.md)).
- **Pi:** follow [T3 Code with Pi](../install/t3-pi.md).

## What changes inside T3 Code threads

Inside a T3 Code thread (not in a plain terminal, including a terminal opened inside T3 Code), HolyAgent teaches your coding agent to use T3 Code's native interface features cleanly:

| Capability                                                                                     | Claude Code                            | Codex                               | `agy`                               | Pi                                              |
| ---------------------------------------------------------------------------------------------- | -------------------------------------- | ----------------------------------- | ----------------------------------- | ----------------------------------------------- |
| **Inline visuals:** show charts or interactive visuals right in the thread when they beat text | Yes (`html_preview` + `html_render`)   | Yes                                 | Yes                                 | Yes                                             |
| **Mid-work questions:** answer you in full without cancelling ongoing work                     | `send_to_user`                         | Message before next tool call       | `send_to_user`                      | Normal reply (`send_to_user` off)               |
| **Question cards:** show any draft or context before opening a multiple-choice card            | `send_to_user`, then `AskUserQuestion` | Message before `request_user_input` | `send_to_user`, then `ask_question` | `ask_user_question` (`send_to_user` off)        |
| **Secrets and passwords:** ask through T3's private secret card instead of chat                | Yes (`request_secret`)                 | Yes                                 | Yes                                 | Off                                             |
| **Pull requests:** create and edit with `holyagent-cli vcs pr`, then link in the thread        | Yes (`link_pull_request`)              | Yes                                 | Yes                                 | Created with `vcs pr`; T3 PR tools off          |
| **Waiting on CI:** watch a pull request cleanly instead of polling in a loop                   | Yes (`watch_pull_request`)             | Yes                                 | Yes                                 | Off                                             |
| **Specialists:** run as separate child threads you can watch, message, or stop                 | Yes (`delegate_task`)                  | Yes                                 | Yes                                 | Run inside Pi via `Agent` (`delegate_task` off) |
| **Browser checks:** headless by default; T3's shared browser only when you ask                 | Yes                                    | Yes                                 | Yes                                 | Visual and screen specialists use `preview_*`   |
| **Moving a thread to a worktree:** hands off cleanly at the end of a turn                      | Yes (`t3_worktree_handoff`)            | Yes                                 | Yes                                 | Off                                             |

## Specialists as threads

When you use Claude Code, Codex, or `agy` in T3 Code, HolyAgent launches specialists as T3 child threads (`delegate_task`) instead of hidden background subagents. You can open any specialist thread to follow its progress, send it a message while it works, or stop it yourself.

- On **Claude Code** and **`agy`**, hooks automatically apply the specialist's rules, block tools a specialist should not use (such as asking you questions directly or launching more agents, plus file edits for readers), and save its final message so the root can close the Assignment cleanly.
- On **Codex**, the first message points the child thread to its `agents/holyagent-*.toml` profile, and the root copies the final report back.
- A child thread opened without a HolyAgent Assignment behaves like a normal root thread.

## Which provider a specialist uses

If you have more than one provider enabled in T3 Code, HolyAgent can route specialist threads across your plans based on live quota usage so you do not burn through a smaller plan early.

HolyAgent reads each enabled provider's current usage window from T3 Code's cache (`~/.t3/caches` or `T3CODE_HOME/caches`) and compares how much of the quota window has elapsed against how much you have used:

- **Plan sizing (`t3.plans`):** tell HolyAgent what each plan costs per month in `~/.holyagent/config.json`, for example `{"claude": 100, "agy": 20}` (use `"agy/claude"` if a model family has a separate limit). Give the full price, without a discount. Once another plan has a price, you can leave `claude` out: HolyAgent asks Claude Code which plan you have. With fewer than two prices, every plan counts as the same size. Smaller plans keep a larger safety reserve—up to 60% for judgment work and 30% for small work, compared with 20% and 5% on your largest plan.
- **Small work** (lookups, quick checks, mechanical edits) goes to whichever enabled plan has the most room relative to its pace.
- **Judgment work** (implementation, debugging, reviews, visual work) goes to the highest-ranked provider with room—Claude first, then the [Pi domain order](pi-providers.md#multiple-providers)—stepping aside if that plan is more than 10 percentage points ahead of pace. Shorter windows (24 hours or less, such as 5-hour session limits) take priority over weekly limits when running ahead.
- **Low room:** once a plan drops below its near threshold (20% default, up to 60% for small plans), it takes small work only. Below its spent threshold (5% default, up to 30% for small plans), it takes no new work until its quota resets. If no provider has room, the thread's own provider runs the task.
- **Manual override:** pass `--provider <name>` (such as `claude`, `codex`, `agy`, or `pi/zai`) to pick a specific provider.

Usage readings older than one hour count as unknown. Providers turned off in T3 Code—or Codex and `agy` before HolyAgent is set up for them—are never selected.

## T3 Code's own settings

If you use Claude Code, Codex, or `agy` in T3 Code, you can opt in to any of HolyAgent's recommended T3 Code settings. Nothing is written until you choose which groups you want:

```sh
holyagent setup t3-code                                 # list the groups without writing anything
holyagent setup t3-code --settings worktrees,branches   # apply only the groups you choose
holyagent setup t3-code --undo                          # remove unchanged settings setup wrote
```

Settings are written to `T3CODE_HOME/userdata/settings.json` (defaults to `~/.t3/userdata/settings.json`), only for keys that are currently unset in T3 Code:

| Group        | What it turns on (when unset in T3 Code)                                                                                                                                                                                                       |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `worktrees`  | Starts every new thread in its own Git worktree (`defaultThreadEnvMode: "worktree"`).                                                                                                                                                          |
| `devices`    | Lets agents use iOS simulators and Android emulators when Xcode or an Android SDK is present (`enableDeviceSupport` and `enableAgentDeviceAccess`).                                                                                            |
| `background` | Keeps agent work running while your computer is locked or in low-power mode (`backgroundActivity` overrides).                                                                                                                                  |
| `writing`    | Formats T3 Code commits and pull requests as Conventional Commits in your own voice without AI attribution (`sourceControlWritingStyle`).                                                                                                      |
| `threads`    | Automatically resumes or snoozes rate-limited threads, pulls branches automatically, and removes agent credits on merge.                                                                                                                       |
| `branches`   | Names new branches using your repository's own convention from `AGENTS.md` or `CLAUDE.md` (`branchNamingMode: "custom"`).                                                                                                                      |
| `cleanup`    | Turns on T3 Code's storage cleanup: deletes a thread's worktree as soon as its pull request merges or 14 days after it settled (keeping any with uncommitted changes), deletes logs after 30 days, and deletes browser captures after 14 days. |

Any setting you already configured in T3 Code is preserved. If T3 Code saves the file while setup is running, setup stops cleanly without overwriting your changes.

## Using Pi in T3 Code

When Pi is your backend, `holyagent setup pi --scope user` enables the Pi provider in T3 Code, fills in your initial startup model from `pi.routes.root` if unset, and applies **all seven** T3 setting groups above (asking you only about `worktrees` and `devices` in the setup screen or via `--worktrees` and `--device-access`).

### Full access is required

Set every Pi thread in T3 Code to **Full access**. In Supervised or Auto-accept edits modes, T3 Code pauses to ask approval on every extension tool call—including HolyAgent's own tools, `codemode`, and background specialists, which can stall waiting on prompts you never see. HolyAgent displays a warning when a Pi thread is not in Full access mode and never changes the mode on its own.

### Dialogs and status messages

T3 Code displays Pi's selection menus, confirmations, text inputs, and editors right in the composer, shows notifications in the work log, and renders status text near the composer. Questions survive app restarts and pause the turn until you answer or stop them.

**Known limitation:** Pi's `todo` tool works in T3 Code, but its live panel is not shown in the UI—ask the root to print its task list when you want to see it.

### The setup screen and its flags

Running `holyagent setup` (or `holyagent setup pi`) opens an interactive terminal screen where you enable integrations, pick Pi providers and capabilities, toggle **New threads in worktrees** and **T3 Device Simulator**, review every planned change, and apply.

- **Keys:** use `←` / `→` to switch tabs, `↑` / `↓` or `j` / `k` to move, `Enter` to toggle, `PageUp` / `PageDown` to scroll, and `Esc`, `q`, or `Ctrl-C` to cancel without writing anything.
- **Skipping the screen:** pass `--worktrees true|false`, `--device-access true|false`, `--<capability> true|false`, `--no-tui`, or `--non-interactive`. Non-interactive terminals, `CI`, and `TERM=dumb` automatically fall back to plain text.
- **Saved reports:** each applied run saves a report under `~/.holyagent/setup-reports/`.

### Browser, Cua Driver, and Devices on Pi

- **Browser:** visual and screen specialists use T3 Code's built-in `preview_*` browser tools. Keep Pi's Tool Search enabled so those tools load on demand. On desktop machines, OpenCode Browse is also available if you want an agent to work in your real Chromium browser ([Giving a specialist a screen](screen.md)).
- **Desktop control (Cua Driver):** because T3 Code does not provide desktop control for Pi, HolyAgent gives `Worker.visual` and `Reviewer.visual` basic desktop actions through the official [Cua Driver](https://github.com/trycua/cua/releases). Make sure `cua-driver --version` works on your `PATH` and grant OS screen/input permissions through Cua's own checks. Administrative, scripting, extension-install, and browser tools in Cua Driver are not exposed. Checked on Linux (v0.62.1 on X11); a macOS permissions walkthrough is planned. Not used where the system gives agents [a screen of their own](screen.md#a-screen-the-system-gives).
- **Mobile devices:** visual specialists can access T3 Code's `device_list`, `device_open`, `device_screenshot`, and `device_close` tools ([Device Simulator toolchains](../install/devices.md)). **Not verified:** whether a live Pi session in T3 Code reaches `device_*` tools.

## Under the hood and verification status

- **How rules load:** for Claude Code, Codex, and `agy`, HolyAgent loads `pkg/runtime/src/instructions/t3-code.md` via `session-start`, `holyagent-cli status`, or `agy-session-start` only when running inside a T3 thread.
- **How T3 runs Pi:** T3 Code launches `pi --mode rpc` (requiring Pi 0.80.5+) and attaches its MCP bridge via `T3_MCP_URL` and `T3_MCP_BEARER_TOKEN`. Model and effort pickers, checkpoints, rollback, `/compact`, the `$` skills menu, worktrees, diffs, pull request tools, and scheduled tasks work in T3 Code; "Auto-compact after" is Claude-only because Pi manages compaction itself.
- **T3 tools filtered on Pi:** HolyAgent keeps `html_render`, `html_preview`, `preview_*`, `t3_preview_*`, and `device_*`, and deactivates T3's thread, orchestration, and scheduling tools (`delegate_task`, `create_threads`, `t3_thread_*`, `schedule_task`, `t3_pending_request`, etc.) so all Pi specialists run uniformly through `@tintinweb/pi-subagents`. Calling a deactivated tool directly or from `codemode` is refused.
- **Verification status:**
  - **Claude Code and `agy`:** verified in live T3 Code threads on Linux (inline visuals, full draft before question cards, specialist threads recorded and closed via `--from-agent`, and plain terminals excluded). Live PR creation/linking/watching and `agy` tool-refusal hooks were checked via tests or prompts only.
  - **Codex in T3 Code:** verified against source and unit tests; not yet verified in a live T3 thread.
  - **Pi in T3 Code:** dialogs and tool filtering verified against T3 Code 0.1.12 and 0.1.13 with a local model stand-in; live specialist completion notices, `device_*` reachability, and the context meter with Billion Context remain unverified.
