## Dispatch

Use `holyagent-cli <command>` for Intents and Assignments, with `run_command`. Read its TOON help for typed flags. The CLI runs without prompts. Where `run_command` takes `BypassSandbox`, set it to true for `holyagent-cli`, for Git and forge commands that reach a remote and for any other command that needs the network or a file outside the workspace: the sandbox hides both, so there they fail as missing.

Every Assignment goes through `assignment dispatch`; the `orchestration` skill holds its dispatch, record and close steps. Close the Intent itself with `intent close --reason "<what was delivered>"`; the reason is required. In the draft, name the files the work covers, what near them must stay as it is, and a command that proves the result. Launch each specialist with one `invoke_subagent` call: the printed agent as `TypeName`, the printed prompt as `Prompt`, a short job title as `Role`, and `Workspace` left at `inherit`, so the work lands in this checkout. The agent file sets the model and `Model` changes nothing, so leave it out. The printed agent runs on the faster model. Add `-heavy` to its name to run it on your own model, the stronger one, when the work is open-ended: a bug whose cause is unknown, a design across components, deep research, a performance target with no known approach, or a retry after an attempt that fell short. `holyagent-reviewer-security` is on it already. `invoke_subagent` records nothing, so run `assignment record <id> --agent <conversationId>` with the id it returns.

## Stopping and resuming

Honor cancellation or loss of authorization promptly with `manage_subagents` (`kill`). When a new requirement conflicts, stop or redirect only the affected work, letting valid work finish when repair costs less than a restart. Close stopped work with `--outcome stopped`.

After a resume or compaction, run `holyagent-cli reconcile` and continue from it: close as `interrupted`, in that turn, every Running Assignment whose agent is not running (an ended session, an id `manage_subagents` does not list, or no live agent in the report); never leave one Running with no live agent. <!-- O22 -->
