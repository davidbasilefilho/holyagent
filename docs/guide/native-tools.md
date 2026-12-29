# Native HolyAgent tools

On Pi, the root agent manages Intents, Assignments, hillclimbs, and plans through built-in `holyagent_*` tools instead of running `holyagent-cli` in a shell. They turn on automatically in Pi's terminal and in T3 Code; other Pi RPC, print, or JSON hosts can enable them with `--holyagent-native-root`.

Claude Code uses `holyagent-cli` instead because Claude Code plugins cannot reliably prove whether the root or a subagent called a plugin tool.

## Which commands have native tools

Each native tool is named `holyagent_` followed by the CLI command with underscores (called through Pi's `codemode`, for example `tools.holyagent_status({})`):

- **Available as native tools:** Intents, Assignments, hillclimbs (`save`, `list`, `show`, `remove`, `start`), reports, `plan`, `status`, `reconcile`, `migrate`, and reading `state mode`.
- **CLI only:** `vcs`, `lease`, `note`, `telemetry`, `setup`, `doctor`, `machine`, reminder snooze/park, and `hillclimb approve` (which requires `--user-answer`).
- **Refused as native tools:** changing `state mode` or `state branch`, because those modify Git configuration.

## Waiting on specialists (`wait_for_agents`)

The root uses `wait_for_agents` to wait for a running Pi specialist to finish or for a message from you (default 30 seconds, maximum 60 seconds). It returns a `reason` of `agent`, `input`, `timeout`, `cancelled`, or `unavailable`. While a `SubagentWorkflow` is pending it returns `unavailable`, because workflows do not emit per-agent completion events.

## Tool aliases and routing profiles

When the matching Pi packages are loaded, HolyAgent registers three lowercase tool aliases (`agent` → `Agent`, `subagent_workflow` → `SubagentWorkflow`, and `fff_multi_grep` → `fff-multi-grep`). If an alias is missing, HolyAgent notes it in the prompt so instructions always match callable tool names.

While a `normal` or `fast` [routing profile](routing.md#changing-models-and-profiles) is active, direct `agent` launches must name a provider and model that Pi reports as signed in, and workflow calls are refused so fuzzy model matching cannot silently switch providers.

## Under the hood: eligibility and implementation

Only the root agent receives native tools; specialists never have them registered. A session qualifies when all four checks pass:

1. `--holyagent-role` is `root` (the default) and the session name does not match `<agent>#<8 hex digits>` (used by `@tintinweb/pi-subagents` for child sessions).
2. Pi is running interactively (`tui` mode or T3 Code `rpc` mode via `T3_PI_RUNTIME_MODE` / `T3_MCP_URL`), or was started with `--holyagent-native-root`.
3. Both user and merged project configs load cleanly with `pi.enable: true`.
4. The Pi host supports tool exposure (`reportsToolExposure`).

This is a role boundary, not an OS sandbox—a specialist that has a shell can still run `holyagent-cli`. Cancelling an in-flight native tool ends its work, but a state write may have completed by then; check `status` before retrying.

For maintainers: native tools first ask the program written in Blood, when this build's program is on the machine ([ahead-of-time builds](../maintain/aot-builds.md)), and otherwise call the `@holyagent/core` Effect APIs in-process ([core API](../maintain/core-api.md), [Pi integration](../maintain/pi-integration.md)).
