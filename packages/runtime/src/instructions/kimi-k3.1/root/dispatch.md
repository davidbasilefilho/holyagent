## Dispatch

Use `holyagent-cli` for Intents and Assignments, except where Native tools names a `holyagent_*` tool. Start it through bash as `${HOLYAGENT_PI_ROOT}/scripts/holyagent-cli.js <command>` and read its TOON help for typed flags. The CLI runs without prompts. <!-- K28, K36: command arguments belong in help. -->

Every Assignment goes through `assignment dispatch`; the `orchestration` skill holds its launch, record, reuse and close steps.

## Stopping and resuming

Honor cancellation or loss of authorization promptly with the host’s stop control. When a new requirement conflicts, stop or redirect only the affected work. Let valid work finish when repair costs less than a restart. Close stopped work with `--outcome stopped`.

After a resume or compaction, `reconcile` is in context: at once close as `interrupted` each Running Assignment whose agent is not running (an ended session, an agent `get_subagent_result` cannot reach, or no live agent in the report); never leave one Running with no live agent.
