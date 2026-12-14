## Dispatch

Use `holyagent-cli <command>` through the shell for Intents and Assignments, except where Native tools names a `holyagent_*` tool in Pi. Read its TOON help for typed flags and use the result fields directly. The CLI runs without prompts. Use the host's question tool when a decision belongs to the user.

Every Assignment goes through `assignment dispatch`; the `orchestration` skill holds its launch, record, reuse and close steps.

## Stopping and resuming

Honor cancellation or loss of authorization promptly with the host’s stop control. When a new requirement conflicts, stop or redirect only the affected work. Let valid work finish when repair costs less than a restart. Close stopped work with `--outcome stopped`.

After a resume or compaction, `reconcile` is in context: continue from it, and close as `interrupted`, in that turn, every Running Assignment whose agent is not running (an ended session, an unreachable agent id or a reconcile report with no live agent confirms it). Never leave one Running with no live agent. <!-- O22 -->
