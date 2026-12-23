# Native HolyAgent tools

On Pi, the main agent can work with HolyAgent through real tools instead of shell commands. It creates an Intent or dispatches an Assignment by calling `holyagent_assignment_dispatch`, and gets typed data back.

You have nothing to turn on when you use Pi in its own terminal or through T3 Code. In any other kind of session, start Pi with `--holyagent-native-root`.

Claude Code has no native tools, because it gives a plugin no trusted way to tell which agent makes a call. There the agent uses `holyagent-cli`.

## What the tools cover

A tool is named `holyagent_` plus its command, with underscores: `assignment dispatch` is `holyagent_assignment_dispatch`. The agent calls it through Pi's codemode, for example `tools.holyagent_status({})`.

- **Available:** Intents and Assignments, reports, plan, status, reconcile, migration, and reading the state mode.
- **Only on the command line:** reminder controls, `vcs`, the heavy-check lease, telemetry, setup and doctor.
- **Refused:** changing the state mode or the name of the state branch. That changes Git configuration, and not every provider has a way to approve it.

The agent prefers these tools when its session lists them, and uses `holyagent-cli` when it does not.

## Who gets the native tools

Only the root gets them, the main agent you talk to. The specialists it starts never do, and the tools are not even registered for them. A session counts as the root's when all of this is true at the moment of the call:

- **Its role is root.** `--holyagent-role` says so, and `root` is the default. The session name must not look like `<agent>#<8 hex digits>`, the name pi-subagents gives every agent it starts. If you name your own session that way, it is taken for a specialist's and refused.
- **A person drives it, or you passed the flag.** Pi's terminal counts, and so does T3 Code. Automation over RPC, `pi -p` and JSON mode do not, so they need `--holyagent-native-root`.
- **HolyAgent is on.** Your own config and the merged project config must both be readable, with `pi.enable` true. If either is off or cannot be read, the tools stay off, flag or no flag.
- **Pi reports how its tools are exposed.** A Pi that does not is not supported. HolyAgent asks for the feature rather than a version number, and the tests run on Pi 1.10.0.

The flag replaces only the second point. It cannot reach a specialist, because a child session does not inherit it.

## What this does not protect

The tools are kept from specialists by role, not by a wall between processes. A specialist with a shell can still run `holyagent-cli`, or start another Pi that is a root of its own.

- **Being the root is not approval.** It gives no permission for other privileged actions, and it does not prove that your account may use a model.
- **T3 Code is recognized, not authenticated.** HolyAgent reads `T3_PI_RUNTIME_MODE` or `T3_MCP_URL` from the environment of a Pi in RPC mode. A program that sets one of them for the Pi it starts is taken for T3 Code.

## When a call is cancelled

Cancelling interrupts the operation, but a state change that has started is finished first, with its commit and its files. The call may therefore have completed. Check the status before you try again. If the process crashes, a change to several files can be left half done.

Reloading, compacting, turning HolyAgent off and closing the session all stop the calls in progress. A tool that stays registered checks its permission again each time it runs. Pi cannot unregister a tool, so after you turn HolyAgent off it keeps a hidden entry for each.

## Wait for an agent

The root also gets `wait_for_agents`. It waits until an agent finishes or you type something, and says which in `reason`: `agent`, `input`, `timeout`, `cancelled` or `unavailable`.

It waits 30 seconds by default and never more than 60. A timeout carries `cache: unknown`, because nobody knows how long the cache lasts.

It cannot wait for a workflow, since workflows announce no end. After a `SubagentWorkflow` call, or with `workflow_pending`, it returns `unavailable` and the root relies on Pi's own notifications.

The tool needs the same permission as the others, and a Pi with an event bus. If the session has an `Agent` tool, it must come from the pi-subagents package HolyAgent supports. Only top-level agents seen on that package's `subagents:*` events count.

## Names for other packages' tools

HolyAgent's text calls tools by names in Pi's own style. So it registers three aliases:

| Alias               | Original tool      |
| ------------------- | ------------------ |
| `agent`             | `Agent`            |
| `subagent_workflow` | `SubagentWorkflow` |
| `fff_multi_grep`    | `fff-multi-grep`   |

They need no root flag, only a Pi that reports tool exposure and `pi.enable` true in your own config. An alias appears only when the original comes from the package version HolyAgent supports and can be called in the session. Every check treats an alias as its original.

When a session has an original without its alias, HolyAgent adds one line to the prompt that names the tool to call. Every name the model reads is then one it can use.

## With a routing profile

If you use a `normal` or `fast` [routing profile](routing.md), a direct `Agent` or `agent` call must name a provider and model that Pi lists as signed in. Being listed does not prove that your account may use the model.

Workflows are refused under a profile, by either name. The workflow package could switch to another provider without telling you. Without a profile, workflows work as they did.

## For maintainers

The tools call the `@holyagent/core` Effect APIs directly, with strict schemas. No CLI process runs and no CLI output is parsed. Pi supplies the working directory, the environment, the authorization and the first-pass prompts, so a model cannot hand itself authority. Results keep their exact data in `details`, and terminal control characters are escaped in the text.

Core also offers typed setup, doctor and VCS operations to trusted hosts. Pi does not expose them, because being the root does not settle who may touch processes, files or GitHub. Hooks belong to the host's lifecycle and the browser server is a long-lived process on stdio, so neither is a tool.

How a session is recognized rests on how Pi and pi-subagents behave:

- `ctx.mode` is `tui` in the terminal. T3 Code is `rpc` plus one of its two variables (`isT3Session` in `packages/integrations/pi/src/t3.ts`). `ctx.hasUI` does not help, because Pi's RPC mode is always given a UI, even with nobody there (`dist/modes/rpc/rpc-mode.js`, read in 1.8.0).
- pi-subagents names a child with `session.setSessionName` before it calls `session.bindExtensions` (`agent-runner.ts`, read in 0.26.3). It passes only `onError`, so Pi leaves the child with no UI and in the default `print` mode (`dist/core/agent-session.js` and `dist/core/extensions/runner.js`).
- Tool exposure is checked by `reportsToolExposure`, and the source of the `Agent` tool by `subagentEventsKnown`, both in `packages/integrations/pi/src/host-features.ts`. The aliases are in `PI_TOOL_ALIASES`, and the line for a missing one comes from `aliasFallbackNote` at `before_agent_start`.

Check all of this again before you allow another version of pi-subagents or another way to start child sessions. A child must:

- not inherit the flag;
- not run in Pi's terminal mode, or in RPC mode with T3 Code's variables;
- carry a `#<8 hex>` session name;
- keep the contract of the tool calls.
