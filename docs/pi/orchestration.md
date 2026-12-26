# How specialists and workflows run on Pi

On Pi, the root hands work to specialists that run in the background, so you can keep talking to it while they work. This page explains how that is launched, how the root knows a specialist is done, and how agents use codemode, Pi's script tool.

You do not have to set anything up. It works once `holyagent setup` has installed the packages.

A few words first. An **Intent** is HolyAgent's record of a goal. An **Assignment** is one bounded task of it, with acceptance criteria, given to one specialist.

## Specialists and workflows

The package [`@tintinweb/pi-subagents`](https://github.com/tintinweb/pi-subagents/) does the launching. It gives the root two tools:

- **`Agent`** starts one specialist.
- **`SubagentWorkflow`** runs a script that starts several, with `agent()`, `parallel()` and `pipeline()`. The scripts are the kind Claude Code uses for its workflows.

HolyAgent calls them `agent` and `subagent_workflow`, aliases its extension registers ([native-tools.md](../guide/native-tools.md)).

What you can rely on:

- **Only HolyAgent's ten specialists can start, and their screen variants** ([extensions.md](extensions.md#what-the-extension-adds)).
- **The root stays free.** A specialist that finishes wakes it with a new turn.
- **The last message is the report.** There is no separate report tool. It ends with an `evidence:` block that the CLI reads ([claude-parity.md](claude-parity.md#specialists)).
- **A workflow never asks you to confirm.**
- **Without workflows, the root starts the specialists one by one.**
- **T3 Code's own `delegate_task` is not used.** HolyAgent turns it off, along with T3's other orchestration tools ([t3-code.md](t3-code.md#t3s-tools-kept-and-deactivated)).

T3 Code counts a turn as finished when Pi is idle. A specialist that finishes later has to start a new root turn for you to see it there ([t3-code.md](t3-code.md#specialists-and-completion-notices)).

`SubagentWorkflow` switches itself off when another extension provides a `Workflow` or `SubagentWorkflow` tool. HolyAgent used to consider another package, [`pi-subagents`](https://www.npmjs.com/package/pi-subagents), and does not use it.

## Codemode

In codemode the model writes a short JavaScript program that calls several tools, instead of calling them one at a time. HolyAgent uses it for the root and every specialist.

| Setting                  | Value HolyAgent uses | What it means                                                                                                                         |
| ------------------------ | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `pi.codemode.mode`       | `only`               | The model sees the other tools through `codemode`. Setup writes this to Pi's `codemode.mode`                                          |
| `pi.codemode.maxWorkers` | `4`                  | At most 4 scripts run at once in one Pi process, the root and its specialists together. Pi's default is 2 (`PI_CODEMODE_MAX_WORKERS`) |

A tool marked `model-only`, such as the question tool, is still called directly and never from a script ([its changelog](https://github.com/juicesharp/rpiv-mono/blob/main/packages/rpiv-ask-user-question/CHANGELOG.md), 2.14.0).

### What a script can do

These facts are from Pi's [codemode docs at 1.5.0](https://cdn.jsdelivr.net/npm/@earendil-works/pi-coding-agent@1.5.0/docs/codemode.md) unless a source is named.

- **It is plain JavaScript in a sandbox**, with no files, network or timers. It reaches the outside only through `tools.<name>(args)` and `models`.
- **It can call any registered tool that allows it.** That depends on the tool's exposure: `direct` while the tool is active, `codemode` always, `deferred` always but not listed, `model-only` and `hidden` never ([0.99.0 changelog](https://pi.dev/changelog/releases/0.99.0), and [a third-party book](https://programmer.ie/books/pi/17-chapter/)). `searchTools()`, `describeTool()` and `ALL_TOOLS` find them.
- **It cannot run a chat model.** Classifier and image models work, at most 4 at once per script. A specialist starts only through an extension's tool.
- **Calls can run together** with `Promise.all` or `Promise.allSettled`. A failed call throws an `Error`. What was done before a failure is not undone, and calls still running when the script ends are cancelled. A failed script keeps its partial output.
- **Limits.** Each script has 256 MB. When all workers are busy a script waits up to 60 seconds, or its `timeout_ms`, and then fails without running ([environment variables](https://pi.dev/docs/latest/environment-variables)).
- **Options** go on the first line: `// @options: {"max_output_tokens", "timeout_ms"}`. `timeout_ms` is unset by default. `max_output_tokens` is 10000, and the full text goes to a temporary file.
- **Memory between calls.** `store` and `load` keep small JSON values, up to 262144 characters each and 1048576 in total ([codemode.md L56-L58][codemode-56]). A write lasts only if the script succeeds.
- **No scripts within scripts.** A script cannot start another `codemode` script.
- **Checks still apply.** Each call inside a script fires the usual tool events with a `parentToolCallId`, and its usage counts for the caller ([extensions](https://pi.dev/docs/latest/extensions)).

HolyAgent counts on starting specialists from a script. Two things are not confirmed by a recorded session: that the tools of `@tintinweb/pi-subagents` and `@aliou/pi-processes` can be called from one, and whether a running script holds up the root's turn. Pi documents no background mode for scripts, so it probably does. `SubagentWorkflow` is what runs in the background.

## The runtime under Pi

This is how HolyAgent's CLI behaves when Pi runs it. The extension sets `HOLYAGENT_HOST=pi`. Unset or `claude` means Claude Code, and any other value is an error.

- **Model and thinking level.** `assignment dispatch` prints `model` and `effort` for each specialist from your `pi.routes` table. `model` looks like `kimi-coding/kimi-for-coding`, without a `:<thinking>` suffix. `effort` goes to the `thinking` of `Agent`, or the `effort` of `agent()`. The root passes both as printed. A launch without a model takes the root's. `off` works only with the `Agent` tool. With `pi.enable` off, neither is printed.
- **Whether workflows are available.** `HOLYAGENT_WORKFLOWS` is `1` or `0`, and `0` until the extension sets it. With `1`, `plan` prints the workflow, with single launches as its `fallback`. With `0` it prints only the single launches (`action: subagent`).
- **Agent ids.** A direct launch is `pi:<agent-id>`, and the extension records it for you ([the launch record](extensions.md#the-launch-record)). A workflow's agent is `pi-workflow:<run-id>/<assignment-id>`. No other form is accepted under Pi.
- **Help text** names Pi's tools and leaves out the `hook` commands that only Claude Code uses. `hook commit-msg` stays.
- **Commit text.** Pi adds nothing to commits itself. The cleaner removes what a model may copy: a "Generated with [pi](https://pi.dev)" line, a `Co-authored-by` that names `pi`, `Pi Coding Agent` or a `pi.dev` address, and `pi.dev/session/` links.

A config with a mistake stops these commands with `ConfigInvalid`.

### Collecting reports

`holyagent-cli assignment reports <file>` writes each specialist's report to its own file and lists them with id, path and words. It takes either of these:

- **A workflow's journal**, `<run id>.workflow.jsonl`.
- **The root's session file**, for agents recorded as `pi:<agent-id>`.

If an agent has several entries, the last one counts. An entry without a usable report is listed in `notAssignmentIds`: as `<run id>#<index> failed|empty|unmatched` for a workflow, and as `pi:<agent-id> missing|error|aborted|stopped|empty|exit` for a single agent.

**An entry can be `unmatched` because the script changed something.** The journal holds no Assignment id. It is found by a key made from the prompt, label, model, agent type, effort, isolation, gate and resume of the call, and the CLI works out the same key from what the dispatch printed. So pass the values as printed, with the Assignment id as `label`. Another agent of the same kind, such as `heavy-writer` for `default-writer`, or another effort is matched too, but another model is not. Do not change `pi.routes` or `pi.enable` between the dispatch and the reports. The reports of a resumed workflow run are always unmatched. A line of the journal that cannot be read refuses the whole file.

### How an ending becomes a status

| Outcome   | Where it shows                                                                                     | Status      | Close as  |
| --------- | -------------------------------------------------------------------------------------------------- | ----------- | --------- |
| `ok`      | record `completed` or `steered` with a result; journal `ok: true` with text                        | done        | `success` |
| `error`   | record `error` (a provider failure, `stopReason` `error`); journal `ok: false`                     | failed      | `errored` |
| `length`  | the last turn stopped at the token limit, `stopReason` `length`                                    | failed      | `errored` |
| `empty`   | it ended without report text: `completed` with an empty result, or journal `ok: true` without text | failed      | `errored` |
| `exit`    | the process ended first: a record still `queued` or `running`                                      | failed      | `errored` |
| `aborted` | record `aborted` (stopped hard at the turn limit); `agent_settled` with `aborted: true`            | failed      | `errored` |
| `stopped` | record `stopped`: the root stopped it                                                              | interrupted | `stopped` |

The journal and the records keep no stop reason, so a report cut off by the token limit can look `ok` there. The extension catches this inside the specialist and marks it as an error ([extensions.md](extensions.md#what-the-extension-adds)).

While a specialist runs, Pi's events say where it is:

| It is                 | Pi's signal                                                                                                                                                                                       |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| launched              | the process started, and `get_state` answers over RPC, or `session_start` fired                                                                                                                   |
| working               | `agent_start`, `tool_execution_start` ([json.md L52-L58, L105-L107][json-52])                                                                                                                     |
| waiting for an answer | an open `extension_ui_request` ([rpc-extension-ui.md L5-L10][rpc-ui-5]), between `ui_prompt_start` and `ui_prompt_end` ([types.ts L1649-L1650][types-1649])                                       |
| done                  | the last message holds the report, then `agent_settled` with `aborted: false` ([json.md L48-L56][json-48])                                                                                        |
| failed                | the last message stopped with `error`, `aborted` or `length`; `auto_retry_end` with `success: false`; or the process exited ([json.md L161-L170][json-161], [cli-integration.md L30][cli-int-30]) |

Never read `agent_end` as done. A retry, a compaction or a queued message can start the work again ([json.md L48][json-48-line]).

## CI and Windows

**CI replays recorded Pi sessions and starts no real Pi.** The recordings and tests are in `packages/integrations/pi/tests` and run in the existing `check` and `windows` jobs. They cover the Pi events HolyAgent relies on (`agent_settled`, tool events, `extension_ui_request`) and T3 Code's `pi --mode rpc` traffic ([t3-code.md](t3-code.md#tests)).

`mise run deps:update` moves the Pi packages and the Pi used for development, but does not record again. If Pi's events changed, a replay fails until you [record them again](../maintain/development.md#re-recording-the-pi-fixtures).

**Windows** differs in a few ways:

- **Bun** is `bun.exe`, or a `bun.cmd` from a global npm install, found on `PATH`, in `$BUN_INSTALL/bin` or in `~/.bun/bin`. No `sh` is needed.
- **`powershell`** is there beside `bash`, for the root and for every role that has a shell.
- **`.cmd` programs** such as `pi` start through `cmd.exe /d /s /c call <program> <args>...`. An argument that quoting cannot protect is refused with a notice: one with `"`, `%`, `^`, `!` or a control character, or with `& | < > ( )` and no space.
- **Exit code 9009** from `cmd.exe` means the program was not found.

The tests imitate Windows for these paths. The `windows` job is where they run for real. Pi itself on native Windows is not verified.

## What Pi offers for this

The rest is research on Pi 1.4.0, useful if you build on Pi yourself. Pi has no workflow engine and no `agent()` of its own, but it has the parts to build one:

| Part                                                                             | What it gives                                                                                                                                                                                                  | Watch out for                                                                                                                                                                          |
| -------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **SDK**, `createAgentSession` ([sdk.md L1-L118][sdk-1])                          | A session inside your program: `prompt()`, `steer()`, `followUp()`, `abort()`, `waitForIdle()`, `subscribe()`, with your own tools, settings and folder                                                        | Needs Node.js or Bun. Codemode and MCP are not included unless you add them                                                                                                            |
| **RPC**, `pi --mode rpc` ([rpc.md L1-L95][rpc-1], [commands][rpc-commands])      | A process that takes JSON lines (`prompt`, `steer`, `follow_up`, `abort`, `get_state`, `set_model`, `switch_session`, `fork` and more), sends events, and forwards dialogs. `RpcClient` is a TypeScript client | An answer to `prompt` means only that it was accepted. You handle crashes and deadlines. Lines end in LF, and `@file` arguments are refused ([cli-integration.md L54-L80][cli-int-54]) |
| **JSON mode**, `--mode json` ([json.md L1-L60][json-1])                          | One run as a stream of events                                                                                                                                                                                  | A failed answer does not by itself give a nonzero exit code ([cli-integration.md L34-L52][cli-int-34])                                                                                 |
| **Print mode**, `-p` ([cli-integration.md L20-L32][cli-int-20])                  | The final text. Exits nonzero on `error`, `aborted` or `length`                                                                                                                                                | No events on the way                                                                                                                                                                   |
| **Extension tools** ([extensions.md L245-L277][ext-245])                         | Checked parameters, structured results, calls to other tools                                                                                                                                                   | Throw to report a failure                                                                                                                                                              |
| **Session files** ([sessions.md][sessions], [session-format.md][session-format]) | A tree of JSON lines you can resume or fork                                                                                                                                                                    | One conversation per session                                                                                                                                                           |
| **The sub-agent example** ([subagent/index.ts L298][subagent-298])               | Separate `pi` processes, one, chained or in parallel (8, with 4 at once)                                                                                                                                       | Example code. The transcripts are thrown away                                                                                                                                          |
| **`pi-durable`** ([README L3, L636-L720][durable-636])                           | Lasting conversations and a graph of tasks                                                                                                                                                                     | Experimental: "API changes without notice"                                                                                                                                             |

Over RPC or JSON, Pi cannot show its trust prompt, and an unanswered `extension_ui_request` holds the run until it times out. Pi leaves deadlines to you ([rpc.md L89][rpc-89]), and sets no limit across processes.

### Codemode next to Claude Code's workflows

| A Claude Code workflow               | Pi's codemode                                                                                                      |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| Starts agents with `agent()`         | Has no `agent()`. "Chat models are listed but cannot be run from scripts" ([codemode.md L20-L35][codemode-20])     |
| Has `parallel()` and `pipeline()`    | Uses plain `Promise.allSettled` and `await` ([L48-L52][codemode-48], [cli.md L158-L178][cli-158])                  |
| Checks an agent's result by a schema | Only a tool with an `outputSchema` gives structured values ([L39-L46][codemode-39], [extensions.md L259][ext-259]) |
| Takes `args`                         | Takes only the script's text, plus `store()` and `load()`                                                          |
| Has no files or shell                | The sandbox has none either, but the script can call `bash`, `read` and `write` as tools ([L7][codemode-7])        |
| Reuses finished results when resumed | Reuses nothing: "tool calls are real: calls made before a failure are not undone" ([L18][codemode-18])             |
| Is a script the host can run         | Is written by the model as a tool's input ([L1-L8][codemode-1])                                                    |

Pi itself keeps `codemode` off until you enable it, with `--tools +codemode` or `defaultTools: ["+codemode"]` ([cli.md L151][cli-151]). Its limits are in [codemode.md L224-L230][codemode-224], and calls from a script pass through every gate ([mcp.md L252][mcp-252]).

[cli-151]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/cli.md#L151
[cli-158]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/cli.md#L158-L178
[cli-int-20]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/cli-integration.md#L20-L32
[cli-int-30]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/cli-integration.md#L30
[cli-int-34]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/cli-integration.md#L34-L52
[cli-int-54]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/cli-integration.md#L54-L80
[codemode-1]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/codemode.md#L1-L8
[codemode-7]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/codemode.md#L7
[codemode-18]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/codemode.md#L18
[codemode-20]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/codemode.md#L20-L35
[codemode-39]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/codemode.md#L39-L46
[codemode-48]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/codemode.md#L48-L52
[codemode-56]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/codemode.md#L56-L58
[codemode-224]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/codemode.md#L224-L230
[durable-636]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/durable/README.md#L636-L720
[ext-245]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/extensions.md#L245-L277
[ext-259]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/extensions.md#L259
[json-1]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/json.md#L1-L60
[json-48]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/json.md#L48-L56
[json-48-line]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/json.md#L48
[json-52]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/json.md#L52-L58
[json-161]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/json.md#L161-L170
[mcp-252]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/mcp.md#L252
[rpc-1]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/rpc.md#L1-L95
[rpc-89]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/rpc.md#L89
[rpc-commands]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/rpc-commands.md
[rpc-ui-5]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/rpc-extension-ui.md#L5-L10
[sdk-1]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/sdk.md#L1-L118
[session-format]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/session-format.md
[sessions]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/sessions.md
[subagent-298]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/examples/extensions/subagent/index.ts#L298
[types-1649]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/src/core/extensions/types.ts#L1649-L1650
