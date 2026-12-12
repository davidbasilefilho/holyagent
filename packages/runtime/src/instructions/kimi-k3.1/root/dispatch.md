## Dispatch

Use `holyagent-cli` for Intents and Assignments, except where Native tools names a `holyagent_*` tool. Start it through bash as `${HOLYAGENT_PI_ROOT}/scripts/holyagent-cli.js <command>` and read its TOON help for typed flags. The CLI runs without prompts. <!-- K28, K36: command arguments belong in help. -->

Dispatch every Assignment in these steps: <!-- K5 -->

1. Run `assignment dispatch` with the draft's typed flags (`--role`: the role the agent will have) or `--id <id>` for Ready work. It writes the brief and returns agent, model and effort or a warm agent, and a `prompt` value. Pass that value verbatim. Keep the brief out of context and use absolute package file paths in it.
2. Launch a single specialist with `agent`. Use `subagent_workflow` to coordinate several Assignments when the route supports it. The launcher records a spawn and says so in its result; otherwise or on `resume`, run `assignment record <id> --agent pi:<agent-id>` (`--failed` on launch failure).
3. On the completion notice, use `assignment close <id> --outcome <o> --report-file <path>` with the original report file. Save a text-only notice verbatim first. Add `--accept "<rationale>"` once its evidence holds.

Send an evidence gap back through `agent` `resume` with the specialist's `pi:` agent id and close again. For a workflow agent, draft a follow-up with `--follow-up-of`.

## Stopping and resuming

Honor cancellation or loss of authorization promptly with the host’s stop control. When a new requirement conflicts, stop or redirect only the affected work. Let valid work finish when repair costs less than a restart. Close stopped work with `--outcome stopped`.

After a resume or compaction, `reconcile` is in context: at once close as `interrupted` each Running Assignment whose agent is not running (an ended session, an agent `get_subagent_result` cannot reach, or no live agent in the report); never leave one Running with no live agent.
