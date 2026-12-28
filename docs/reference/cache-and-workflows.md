# Cache and workflows

How HolyAgent preserves prompt caches and orchestrates multiple specialists in a single workflow call.

## Keeping the cache warm

Model providers discount recently cached prompt prefixes. HolyAgent keeps prefixes stable by structure—prompts never mention caches, TTLs, or token costs:

- **Fixed prefix first:** agent instructions, skills, and tool lists contain no dates, counters, or dynamic state. Specialists receive a two-line prompt pointing to a brief with a fixed section order, and tools/agents stay constant for the session.
- **1-hour specialist cache:** specialists wait on long builds and tests; 5-minute caches expired 58 times across 3 days of real use, rewriting 15 million tokens. `holyagent setup claude` sets `subagentPromptCacheTtl: "1h"` (Claude Code 2.1.242+; use `--subagent-cache-ttl 5m` if all commands are short). On Pi, HolyAgent sets `PI_CACHE_RETENTION=long` ([Pi guide](../guide/pi.md#prompt-caching-and-context-compression)). Codex manages cache lifetime automatically.
- **Compact outputs:** `holyagent-cli` emits TOON, reports follow a fixed schema (`result` through `evidence:`), and verbose logs go to files outside the repo so root context grows slowly.

## Running several specialists at once (workflows)

When the host supports workflows (Claude Code `Workflow`, Pi `SubagentWorkflow`) and two or more Ready Assignments belong together (parallel writers, writer → reviewer pipelines, or batched items), `holyagent-cli plan` recommends `action: workflow` (and `action: subagent` for single Assignments or hosts without workflows such as Codex). Disable workflows in Claude Code with `CLAUDE_CODE_DISABLE_WORKFLOWS=1`, `disableWorkflows: true`, or `enableWorkflows: false`.

- **Inline scripts only:** the root writes plain JavaScript starting with literal `export const meta = { name, description }`, calling `agent(prompt, { agentType: "holyagent:<agent>", effort, label })` (no `holyagent:` prefix on Pi; `label` = Assignment id), using `pipeline()` per item and `parallel()` only for barriers, and returning `{ done: [ids] }` so full reports stay out of root context.
- **Bounded rounds:** unbounded `while`/`do`/`for` loops are refused by the AST check; each review/repair round is its own workflow or direct launch set.
- **Auto-approval:** inline scripts whose `agent()` calls all name valid HolyAgent base agents as string literals skip permission prompts via the [`workflow` hook](../guide/hooks.md#workflow).
- **Recording results:**
  ```sh
  holyagent-cli assignment record <id> --agent workflow:<run-id>/<id>
  holyagent-cli assignment reports <journal.jsonl>
  holyagent-cli assignment close <id> --outcome <o> --report-file <path> [--accept "<rationale>"]
  ```
  (On Pi, workflow agent ids use `pi-workflow:<run-id>/<id>`.)
