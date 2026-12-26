# Using HolyAgent in T3 Code

[T3 Code](https://github.com/pingdotgg/t3code) is the app you work in when HolyAgent runs on Pi. You open threads there, answer questions, watch the browser and review the diff, while Pi does the work behind it. This page explains how the two fit together, what setup changes in T3 Code, and what does not work yet.

To install, follow the [quickstart](../guide/usage.md#install), or the [migration guide](../guide/usage.md#migrate-to-t3-code) if you used Pi on its own. Then remember three things:

1. **Give the thread Full access.** Anything less makes every tool call ask you first ([why](#full-access-is-required)).
2. **Ask the root for its task list.** T3 Code does not show Pi's live one.
3. **Trust the folder** you work in, or Pi skips the project's own extensions, skills and MCP servers ([configuration.md](configuration.md#project-trust)).

T3 Code can also run Claude Code, Codex and the Antigravity CLI with HolyAgent. [HolyAgent in T3 Code](../guide/t3-code.md) has the rules they follow there and where Pi differs.

## Full access is required

T3 Code has three access modes for a Pi thread: Supervised, Auto-accept edits and Full access. There is no "Auto" mode. Pick Full access in the composer.

In the other two, T3 asks you to approve the calls of every extension tool. HolyAgent's tools and codemode are extension tools, and a specialist in the background could wait for an answer you never see.

**If a thread is below Full access**, HolyAgent shows a status near the composer and a notice on the next run. It does not stop you, and setup never changes the mode. When you switch, T3 restarts the session and continues it.

T3 passes the mode in `T3_PI_RUNTIME_MODE`, as `approval-required`, `auto-accept-edits` or `full-access`. An unset one counts as Full access. HolyAgent knows it is in T3 Code when Pi runs in RPC mode and that variable or `T3_MCP_URL` is set.

## Dialogs and status only

HolyAgent talks to you through the few things T3 Code shows for Pi ([Pi's documentation](https://pi.dev/docs/latest/rpc-extension-ui)):

| Pi call                                | Where you see it  |
| -------------------------------------- | ----------------- |
| `select`, `confirm`, `input`, `editor` | In the composer   |
| `notify`                               | In the work log   |
| `setStatus`                            | Near the composer |

- **Questions work.** You can close and reopen the app while one is open, and your answer arrives once. **Stop generation** dismisses it without an answer, and stops the whole turn.
- **The task list is not shown.** The `todo` tool works, but its panel does not appear, because T3's Pi adapter shows only the sub-agent widget ([capabilities](https://github.com/pingdotgg/t3code/blob/v0.1.12/packages/provider-pi/src/server/adapter.ts#L159-L164), [widget handler](https://github.com/pingdotgg/t3code/blob/v0.1.12/packages/provider-pi/src/server/adapter.ts#L1838-L1857)).
- **A question always holds the turn.** Pi has no question in T3 Code that waits while the work goes on.

We checked this with the T3 Code 0.1.12 web client and Pi 1.5.0, and again with [T3 Code 0.1.13](https://github.com/pingdotgg/t3code/releases/tag/v0.1.13), [Pi 1.7.0](https://github.com/earendil-works/pi/releases/tag/v1.7.0) and version 2.16.0 of the question and todo extensions. A local stand-in played the model, so no real provider sign-in was tested.

## The setup screen and its flags

`holyagent setup pi` opens a screen where you pick what to turn on. Nothing is written until you review and apply. The basics are in [the usage guide](../guide/usage.md#the-t3-code-setup-screen).

These rows are about T3 Code:

| Row                      | Starts | What it sets                                     | When you see it                                                                                                                   |
| ------------------------ | ------ | ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| T3 Device Simulator      | off    | `enableDeviceSupport`, `enableAgentDeviceAccess` | On a computer with a desktop where the device tools are supported, even when some are missing, while `pi.t3.deviceAccess` is true |
| New threads in worktrees | on     | `defaultThreadEnvMode`                           | While `pi.t3.worktrees` is true                                                                                                   |

They appear when Pi is in use, the scope is `user`, T3 Code is installed, and you are not undoing or in a cloud session.

The same screen has a row for each model provider and for each HolyAgent [capability](configuration.md#capabilities). A provider's checkbox means HolyAgent may use it. It does not choose a default model. A capability row starts from your current config, and writes `pi.features.<key>` only if you change it. One the machine cannot offer says so. At scope `project` or `local` it writes to the project's `.holyagent/config.json`, but not through a symlink, and it cannot turn on what your own config switched off for good, such as `computerUse`. If your choices cannot be saved, the packages and settings are not touched either.

**Keys**

| Key                                                | What it does                                                              |
| -------------------------------------------------- | ------------------------------------------------------------------------- |
| Up, Down, `j`, `k`                                 | Move                                                                      |
| Enter                                              | Change the focused row, or press the focused button                       |
| **Review choices**                                 | Show the plan, with what will be added, what is there and what is skipped |
| Apply, on the review                               | Run setup and show its report                                             |
| Back, on the review                                | Return with your choices kept                                             |
| Page Up, Page Down, the mouse wheel, the scrollbar | Scroll a long review or result                                            |
| Esc, `q`, Ctrl-C                                   | Cancel and write nothing. While setup is applying, Ctrl-C stops it        |

`NO_COLOR` or `TERM=dumb` removes the colors, and `FORCE_COLOR` forces them. A terminal that is not UTF-8 gets plain characters.

**Flags** skip the screen and apply at once. The choice you do not name stays on.

| Flag                          | Effect                                                                                             |
| ----------------------------- | -------------------------------------------------------------------------------------------------- |
| `--worktrees true\|false`     | New threads start in a worktree (`defaultThreadEnvMode "worktree"`), or T3's setting is left alone |
| `--device-access true\|false` | Device access is written where a device host is found, or left out                                 |
| `--no-tui`                    | No screen, both choices on                                                                         |

Without a terminal, in CI or in a dumb terminal, setup prints plain lines instead. If the screen fails to start, setup says so and changes nothing.

The screen is built with OpenTUI and Solid, which the public package installs for your platform.

## T3 settings written by setup

Setup adds the settings below to T3 Code's file, `userdata/settings.json` in `T3CODE_HOME` (`~/.t3` by default). **It only fills in what is missing.** A value you set stays, whatever it is.

It does this for `holyagent setup pi` at scope `user`, with `pi.enable` on, outside cloud sessions and only where T3 Code is installed. It reads your own `~/.holyagent/config.json` alone, so a repository cannot steer it.

| Setting                                                                                            | Value                                                                                                                                                            | T3's default                | Only when                                                                                           |
| -------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- | --------------------------------------------------------------------------------------------------- |
| `providerInstances.pi` (`driver`, `enabled`)                                                       | `"pi"`, `true`                                                                                                                                                   | the Pi provider is off      | the entry is not another driver's, and its `config.enabled` is not false                            |
| `defaultModelSelection`                                                                            | the root's provider, model and thinking level                                                                                                                    | unset                       | it was never set, and the Pi provider is there. Written once                                        |
| `enableDeviceSupport`, `enableAgentDeviceAccess`                                                   | `true`                                                                                                                                                           | `false`                     | Xcode's iOS simulator or an Android SDK is found, `pi.t3.deviceAccess` is true and the choice is on |
| `defaultThreadEnvMode`                                                                             | `"worktree"`                                                                                                                                                     | `null` (local)              | `pi.t3.worktrees` is true and the choice is on                                                      |
| `backgroundActivity`                                                                               | `profile` `"custom"`, `baseProfile` `"balanced"`, and `pauseWhenHostLocked`, `pauseWhenHostLowPower` and `pauseWhenClientLowPower` set to `false` in `overrides` | `true` for all three        | the file has no `backgroundActivity`                                                                |
| `sourceControlWritingStyle` (`mode`, `customInstructions`)                                         | `"conventional_commits"`, with instructions that keep AI agents, sessions and attribution out of commits and pull requests                                       | `"repo_conventions"`, empty | the file has no `sourceControlWritingStyle`                                                         |
| `branchNamingMode`, `branchNameInstructions`                                                       | `"custom"`, and the rule below                                                                                                                                   | `"static"`, empty           | that key is missing                                                                                 |
| `removeAgentCreditsOnMerge`, `autoResumeLimitedThreads`, `snoozeLimitedThreads`, `defaultAutoPull` | `true`                                                                                                                                                           | `false`                     | that key is missing                                                                                 |
| `storageCleanup.worktreeOnMerge`                                                                   | `true`                                                                                                                                                           | `false`                     | that key is missing                                                                                 |
| `storageCleanup.logsAfterDays`, `browserArtifactsAfterDays`, `worktreeSettledAfterDays`            | 30, 14, 14                                                                                                                                                       | `null` (never)              | that key is missing                                                                                 |

Names and defaults are from T3's settings code on `main`, read on 2026-11-08, so a T3 release can differ. `pi.t3.scope: "project"` writes nothing yet.

What a few of them mean for you:

- **Background work goes on** while your computer is locked or in low power mode. T3 would pause it, and a specialist would stall. T3 already keeps it running on battery.
- **Storage cleanup.** Logs go after 30 days, screenshots and recordings after 14, and the worktree of a merged or closed thread after 14 days or as soon as its pull request merges. T3 keeps a worktree with uncommitted changes. Change this in Settings, Worktrees, Cleanup.
- **The starting model** is used for new threads that have no choice of their own ([settings schema](https://github.com/pingdotgg/t3code/blob/ca81b7b97a1c4b91e5ac25768d0f6629f37732fd/packages/contracts/src/settings.ts#L1460-L1463), [how a thread picks it](https://github.com/pingdotgg/t3code/blob/ca81b7b97a1c4b91e5ac25768d0f6629f37732fd/apps/web/src/hooks/useHandleNewThread.ts#L201-L231)). Change it with the model picker.

**Left to you**, in T3's Settings: the context meter and the notifications, which belong to each device, and the model that writes commit and pull request text. Setup also leaves alone the merge method, Pi's launch settings, the update checks, and everything whose T3 default is already right: `defaultRuntimeMode` (`"full-access"`), `enableAgentBrowserAccess`, `continueThreadsAfterServerUpdate`, `newWorktreesStartFromOrigin`, `sidebarAutoSettleOnMerge`, `followUpBehavior` (`"steer"`) and `planModeEnabled`. It does not check whether a company policy caps the access mode.

### Branch names

T3 Code names the branch of a new thread, by default with the prefix `t3`. Setup asks it to follow your repository instead:

> Name each branch by the repository's own branch naming convention, as its AGENTS.md, CONTRIBUTING guide or existing branch names show it. When the repository states none, use a short, lowercase, hyphenated name under the `t3/` prefix.

**Write your branch convention in `AGENTS.md` or `CLAUDE.md`.** The model that picks the name cannot search the repository. On Pi, all it sees is the thread's first message and those files, from Pi's own folder, the worktree and its parents. It does not open a CONTRIBUTING guide or list branches, and sees an attached image only by name, type and size. If you added `--no-context-files` to Pi's launch arguments, it does not see those files either. We did not check other providers.

The rule applies to all projects. T3 identifies a project by a random id in its own database, so setup cannot write one rule per project.

### When T3 Code is open

T3 Code can save its settings while setup is writing them. Setup checks for that just before it writes and again afterwards:

- **The file changed in between.** Setup writes nothing and tells you. Run it again.
- **The result is not what setup wrote.** It puts the old content back, or leaves a newer save alone, and tells you. Close T3 Code and run setup again.
- **The file is not valid.** Setup stops and leaves it as it is.

A save at the very last moment can still be lost. T3's own [issue #18571](https://github.com/pingdotgg/t3code/issues/18571) has the background.

### Undo and doctor

`holyagent setup --undo` removes only what setup added, and only while the value is still the one it wrote. What you changed stays and is named. The record is in `holyagent/setup-records.json`, in the Claude Code folder. If the undo fails, run it again. `--dry-run` shows the plan and writes nothing.

`holyagent doctor --scope user` prints `ok t3 settings`, or a `~` hint with the missing keys or an unreadable file. A value you chose counts as fine. These lines never fail doctor, and `--fix` does not write the settings.

## Browser

The visual specialists use T3 Code's own browser, so you can watch. A screen specialist does too, and HolyAgent starts no hidden browser there ([screen.md](screen.md#headless-the-browser-use-mcp-server)). OpenCode Browse and computer use stay available on a machine with a display, because they drive your real browser and desktop.

T3's browser tools are:

- `preview_status`, `preview_open`, `preview_dialog`, `preview_navigate`, `preview_resize`, `preview_set_appearance`
- `preview_snapshot`, which gives the page's structure, console, network and a screenshot
- `preview_act`, which clicks, types, hovers, selects, drags, uploads, presses and scrolls
- `preview_evaluate`, `preview_wait_for`, `preview_recording_start`, `preview_recording_stop`

The list is from a [third-party copy](https://git.kaki87.net/VibedByKaKi/t3-code-android-nightly/src/branch/main/apps/server/src/mcp/toolkits/preview/tools.ts) of T3's source and [discussion #24799](https://github.com/pingdotgg/t3code/discussions/24799), which also names `t3_preview_list` and `t3_preview_close`. Separate console and network tools are only proposed there.

**Do not turn off Tool Search to save space.** Pi loads these tools when the model looks for them. In T3 0.1.12, turning Tool Search off can load them all up front ([source](https://github.com/pingdotgg/t3code/blob/v0.1.12/packages/provider-pi/src/server/mcpExtensionSource.ts#L489-L520)). T3 has no switch for the browser tools on Pi ([issue #4150](https://github.com/pingdotgg/t3code/issues/4150)).

## Computer use through Cua Driver

T3 Code has no desktop control for Pi ([issue #31437](https://github.com/pingdotgg/t3code/issues/31437), with a proposal in [#32088](https://github.com/pingdotgg/t3code/issues/32088)). HolyAgent adds it with the official Cua Driver.

1. Install the [Cua Driver release](https://github.com/trycua/cua/releases/tag/cua-driver-rs-v0.62.1) for your system.
2. Check that `cua-driver --version` works in the environment that starts Pi.
3. Run the driver's own permission checks. HolyAgent does not ask for or change permissions of your system.

Only `Worker.visual` and `Reviewer.visual` get it, on a machine with a display and with Pi's MCP and computer use on. They get basic actions such as listing windows, clicking and typing. The driver's administration, its scripts, its extension installer and its browser tools are not exposed. See Cua's [quickstart](https://cua.ai/docs/cua-driver/quickstart), [connect your agent](https://cua.ai/docs/cua-driver/guides/connect-your-agent) and [operate](https://cua.ai/docs/cua-driver/guides/operate).

**If you had an older computer-use package**, setup leaves its registration in Pi and HolyAgent refuses its desktop tools. Remove it in Pi if you do not need it. Its confirmation settings are cleared only when HolyAgent wrote them and you did not change them.

We checked version 0.62.1 on Linux: it connected and listed windows on a separate X11 desktop, and only the visual sessions got its tools. On Windows we inspected the release but have not tested the desktop.

## Devices

T3 Code can open iOS simulators and Android emulators, and its `device_list`, `device_open`, `device_screenshot` and `device_close` tools belong to the visual roles. Taps and typing go through the `agent-device` command. iOS needs macOS with Xcode, and Android needs the Android SDK ([T3's page, third-party copy](https://git.cafe/pingdotgg/t3code/blob/d06f0ff1048d42a156824765316c5a2dc54f5bca/docs/user/devices.md)).

Setup turns on the access when it finds one of them. By hand, it is Settings, Integrations, Devices, "Agent device access", and then a new session. Setup looks for Xcode in `DEVELOPER_DIR`, then `/Applications/Xcode.app`, and for the Android SDK in `ANDROID_HOME`, `ANDROID_SDK_ROOT`, then Android Studio's usual folder.

**We have not confirmed that a Pi session can reach these tools.** T3 documents none for Pi.

### Preparing the local Android device host

[device-toolchains.md](device-toolchains.md) covers every system. On a new Windows x64 machine:

1. Read Google's terms and download the Windows **Command-line Tools** ZIP from [the official page](https://developer.android.com/studio#command-tools). Then run `holyagent setup pi --device-access true --android-sdk-tools-zip "<absolute ZIP path>"`. Setup checks that it is Google's file and unpacks it into the default SDK folder. It runs nothing from it and replaces no tools you have.
2. In your own terminal, with a compatible JDK, run the `sdkmanager --licenses` command it shows, and answer Google's questions yourself ([licenses](https://developer.android.com/tools/sdkmanager#licenses)).
3. Run `holyagent setup pi --device-access true` again. It installs the missing Platform-Tools and Emulator, and checks them.

Setup never accepts a license, asks for administrator rights or changes your `PATH`.

T3 also needs a virtual device with its system image, hardware acceleration, and an `ffmpeg` with `libx264`. Setup checks these and looks at `SERVE_EMU_FFMPEG` before `PATH`. It cannot see the `PATH` of a T3 Code that is already running. So update and restart T3's environment server if needed, open the Device panel in a project, start the device and check that the picture moves ([T3's list of needs](https://github.com/pingdotgg/t3code/blob/v0.1.13/docs/user/devices.md#host-prerequisites)).

## Specialists and completion notices

HolyAgent's specialists run inside Pi ([orchestration.md](orchestration.md#specialists-and-workflows)), not as T3 threads. When one finishes, it starts a new turn of the root.

T3 Code counts a turn as done once Pi is idle, so this new turn has to show up as one. We assume it does, and have not confirmed it in the app.

T3's own `delegate_task` would create threads that last, while a Pi sub-agent shows as a progress card. HolyAgent does not use it, so that its specialists work the same everywhere.

## T3's tools: kept and deactivated

T3 Code gives every Pi session its own tools. HolyAgent keeps the ones for seeing things and turns the others off for the root:

| Tool                                                                                                                                                                                                                      | Kept | Why                                                                                                                                                                                          |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `html_render`, `html_preview`                                                                                                                                                                                             | yes  | The root shows you things with them ([T3's page](https://github.com/pingdotgg/t3code/blob/main/docs/user/html-renders.md))                                                                   |
| `preview_*`, `t3_preview_*`                                                                                                                                                                                               | yes  | The [browser](#browser)                                                                                                                                                                      |
| `device_*`                                                                                                                                                                                                                | yes  | [Simulators and emulators](#devices)                                                                                                                                                         |
| `orchestrator_capabilities`, `delegate_task`, `task_status`, `task_cancel`                                                                                                                                                | no   | HolyAgent has its own specialists                                                                                                                                                            |
| `create_threads`, `t3_thread_launch`, `t3_thread_list`, `t3_thread_read`, `t3_thread_update`, `t3_thread_send`, `t3_thread_wait`, `t3_thread_interrupt`, `schedule_task`, `list_scheduled_tasks`, `delete_scheduled_task` | no   | HolyAgent does not work with T3 threads. You can still schedule tasks in T3's interface                                                                                                      |
| `t3_pending_request`                                                                                                                                                                                                      | no   | It manages requests that are already open, and does not ask you anything ([source](https://github.com/pingdotgg/t3code/blob/v0.1.12/apps/server/src/mcp/toolkits/thread/tools.ts#L129-L147)) |
| Any other T3 tool, such as `t3_thread_search` and those of [PR #15219](https://github.com/pingdotgg/t3code/pull/15219)                                                                                                    | no   | Only the families above are kept                                                                                                                                                             |

You may still see a turned-off name in a list inside codemode. Calling it is refused, from a script too.

T3 has no setting for this. A specialist is not affected, because its tools come from its own file.

## What you use from T3 Code as it is

| Feature                            | On Pi       | Notes                                                            |
| ---------------------------------- | ----------- | ---------------------------------------------------------------- |
| Model and effort pickers           | yes         | Per thread                                                       |
| Checkpoints and rollback           | yes         | Forks and provider switches carry a T3 summary. `/compact` works |
| Skills menu (`$`)                  | yes         | Your Pi skills and the project's                                 |
| Worktrees, terminal, diff, PR flow | yes         | They do not depend on the provider, as far as we can tell        |
| Context meter                      | yes         | Not checked together with Billion Context                        |
| Scheduled tasks and webhooks       | in the app  | They run from T3's own scheduler                                 |
| Permission mode                    | Full access | [Required](#full-access-is-required)                             |
| "Auto-compact after"               | no          | Documented for Claude only. Pi compacts on its own               |
| MCP servers managed in T3          | unknown     | HolyAgent uses Pi's own MCP configuration                        |

## How T3 runs Pi

T3 Code starts your own `pi` with `pi --mode rpc`, so your models, sign-ins, extensions and skills carry over. It needs Pi 0.80.5 or newer. Pi is off in T3 Code until you enable it, which setup does. In T3 you can set Pi's path, environment variables and launch arguments, except ones that change the mode or pick a session ([T3's Pi page](https://github.com/pingdotgg/t3code/blob/main/docs/user/providers-pi.md), [PR #7211](https://github.com/pingdotgg/t3code/pull/7211)). T3 marks its Pi support as Early Access, so details can change.

T3's own tools come over a bridge that it adds to Pi, with `T3_MCP_URL` and `T3_MCP_BEARER_TOKEN` for the session at `http://127.0.0.1:<port>/mcp` ([T3's page](https://github.com/pingdotgg/t3code/blob/main/docs/orchestration-v2/orchestrator-mcp-server.md)). They work without Pi's MCP extension. Entries in T3's `mcp.json` win over Pi's own.

HolyAgent gives the root its native `holyagent_*` tools in T3 Code by itself. Another program that drives Pi over RPC has to start it with `--holyagent-native-root` ([native-tools.md](../guide/native-tools.md#who-gets-the-native-tools)).

T3's background service reads `T3CODE_*` variables from `~/.t3/service.env`, and its settings can apply to one environment, to all, or to one project ([project settings](https://github.com/pingdotgg/t3code/blob/main/docs/user/project-settings.md)).

### How the tools are turned off

This part is for people who work on HolyAgent.

- **Names.** T3 declares tools under `mcp__t3-code__`, with `mcp__t3_code__` aliases ([bridge at 0.1.12](https://github.com/pingdotgg/t3code/blob/v0.1.12/packages/provider-pi/src/server/mcpExtensionSource.ts#L396-L536)). `isDeactivatedT3Tool` in `packages/core/src/pi/tools.ts` checks both.
- **When.** The extension takes the tools out with `pi.setActiveTools` when a session starts, before a run, on return to an earlier branch and after a Tool Search. It also filters the tool declarations of each request, because Pi can restore the tools of a saved turn.
- **Tool Search** can still pick one. HolyAgent leaves it out of the receipt, but Pi has counted it among the matches. The check on each call is what refuses it.
- **The cache** is not affected when nothing had to be removed. Loading an allowed tool in mid-turn can still change the request ([caching-and-subagents.md](caching-and-subagents.md#cache-target)).
- **What may remain** is a small part about orchestration in T3's first prompt.

## To verify

The automated tests replay made-up T3 traffic. They do not start T3 Code or sign in to a provider. These points still need a real check:

- which T3 release first had the Pi provider, and whether T3's documentation matches the release you use
- the exact `preview_*` tools on T3's `main`, and the names Pi sees
- whether T3 adds its tools again after HolyAgent removed them, and whether Tool Search still finds a removed one
- Pi 1.x with T3's use of `agent_settled` and `clear_queue`, which mentions Pi 0.84.4, 0.85.1 and 0.86
- whether a specialist that finishes late starts a turn you can see
- whether Pi reaches `device_*`
- whether the settings above keep their names and defaults
- the context meter with Billion Context
- questions that do not hold the turn and a visible task list, once T3's Pi adapter supports them

## Tests

The tests replay `pi --mode rpc` traffic that we wrote from T3's launch code and Pi's types. It was not recorded from T3. They run in the existing `check` and `windows` jobs and check that HolyAgent uses only `select`, `confirm`, `input`, `editor`, `notify` and `setStatus`, and never `setWidget`, `custom()` or `setTitle`.

`t3.test.ts` and `extension.test.ts` in `packages/integrations/pi/tests` cover the detection of T3, the access mode, the active tools and the refused calls. The fixture of a specialist that finishes late only documents what we assume.

A Pi update can make a replay fail. Then [write the traffic again](../maintain/development.md#re-recording-the-pi-fixtures).

## Sources

Read on 2026-11-07 unless a line above says otherwise. T3's documents were read in part, and some of its source through copies.

- **T3 Code:** [repository](https://github.com/pingdotgg/t3code), [FAQ](https://github.com/pingdotgg/t3code/blob/main/docs/user/faq.md), [ACP providers](https://github.com/pingdotgg/t3code/blob/main/docs/user/providers-acp.md), and the pages linked above. The branch generator was read on 2026-11-09, in `TextGenerationPrompts.ts` at commit `78f462c4` and in the `t3-code-android-nightly` copy.
- **Pi:** [RPC](https://pi.dev/docs/latest/rpc), [extension UI](https://pi.dev/docs/latest/rpc-extension-ui), [extensions](https://pi.dev/docs/latest/extensions), [packages](https://pi.dev/docs/latest/packages), [settings](https://pi.dev/docs/latest/settings), [security](https://pi.dev/docs/latest/security), [example tools.ts](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/examples/extensions/tools.ts).
- **Cua:** [repository](https://github.com/trycua/cua), [releases](https://github.com/trycua/cua/releases).
- **Third-party copies of T3's source:** [bridge](https://git.cafe/pingdotgg/t3code/blob/c273a8f6fa921f02e7f2fc2d055aa6891cfe04f9/packages/provider-pi/src/server/mcpExtensionSource.ts), [HTML tools](https://git.cafe/pingdotgg/t3code/blob/e2875821820e34047bc70bc786b8b39ef3fc35eb/apps/server/src/mcp/toolkits/html/tools.ts).
- **Other third-party pages:** [DeepWiki on MCP and preview](https://deepwiki.com/pingdotgg/t3code/5.9-mcp-and-preview-automation), [flaviocopes.com on T3 Code](https://flaviocopes.com/t3-code/), and the package pages of `pi-pstack-adapter` 0.7.0, `pi-lazy-tools` and `pi-capability-index`.
