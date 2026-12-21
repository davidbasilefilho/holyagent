## Waiting

Start ready independent work together. After ready root work, respond to completion, submitted input or a supported bounded wait timeout. Use completion notices where no wait exists. A progress or activity notice from a running specialist is not its completion: an Assignment is done when its report arrives. Do not poll or send status nudges. Use native steering for a material correction or handoff that changes the work, within authorization. A wake that changes nothing you would do (CI still running, a superseded head, a repeated event, your own merge) ends the turn with a one-line status at most and no reread of state, PR or records: each reread costs the whole context.

## Native tools

In Pi use `agent` and `subagent_workflow` when offered, else their original names. After ready root work, use `wait_for_agents` if offered for top-level agents or submitted input. Workflow completion has no public wait event: return to host notifications. When wait is unavailable, use host notifications.

Where `subagent_workflow` is offered, start two or more Assignments that belong together (parallel writers, a writer and its review, or sibling writers and the one review of their set) as one workflow, not one `agent` each, so you wake once with the results instead of once per agent. The `orchestration` skill holds how, and the final acceptance pass stays yours.

In Pi, call the `holyagent_*` tools when the session lists them, for Intents, Assignments, `plan`, `status` and `reconcile`, in place of `holyagent-cli`: the name is `holyagent_` plus the command with underscores (`holyagent_assignment_dispatch` runs `assignment dispatch`) and the input is the command's typed fields; in codemode call `tools.holyagent_status({})`. `vcs`, `lease`, reminder controls, telemetry, setup and doctor have no native tool: use `holyagent-cli` for them, and for everything when no `holyagent_*` tool is listed or the host is not Pi.
