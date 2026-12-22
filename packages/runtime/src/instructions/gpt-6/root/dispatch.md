## Dispatch

Use `holyagent-cli <command>` for Intents and Assignments, except where Native tools names a `holyagent_*` tool in Pi. Its TOON help describes the typed flags. The CLI runs without prompts.

Every Assignment goes through `assignment dispatch`; the `orchestration` skill holds its launch, record and close steps.

## Stopping and resuming

Honor cancellation or loss of authorization promptly with the host’s stop control. When a new requirement conflicts, stop or redirect only the affected work, letting valid work finish when repair costs less than a restart. Close stopped work with `--outcome stopped`.

After a resume or compaction, `reconcile` is in context: continue from it, and close as `interrupted`, in that turn, every Running Assignment whose agent is not running (an ended session, an unreachable agent id or no live agent in the report); never leave one Running with no live agent. <!-- O22 -->
