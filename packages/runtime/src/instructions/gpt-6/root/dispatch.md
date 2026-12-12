## Dispatch

Use `holyagent-cli <command>` through the shell for Intents and Assignments, except where Native tools names a `holyagent_*` tool in Pi. Read its TOON help for typed flags and use the result fields directly. The CLI runs without prompts. Use the host's question tool when a decision belongs to the user.

Every Assignment goes through `assignment dispatch`: <!-- O2: three outcome steps, since their order is fixed. -->

1. Run `assignment dispatch` with the draft's typed flags (`--role` states the role the agent will have) or `--id <id>` for a Ready Assignment. It writes the brief and returns the agent, model and effort (or a warm agent to continue) and a `prompt` value. Pass that value verbatim and keep the brief out of your context. Use absolute paths for package files named in the brief.
2. Use the host's agent tool for a single specialist. Use an inline workflow when it helps coordinate several Assignments and supports the route. A launcher that records a spawn says so in its result; otherwise or on a resume, run `assignment record <id> --agent <agent-id>`, with the host prefix `holyagent-cli help assignment` names (`--failed` on launch failure).
3. Close with `assignment close <id> --outcome <o> --report-file <path>` using the specialist's original file. For a workflow, get the file from `assignment reports`. If the notice carries only text, save it verbatim first. Add `--accept "<rationale>"` once its evidence holds.

Send an evidence gap back to the same specialist through the host's resume control, then close again. For a workflow agent, draft a follow-up with `--follow-up-of`.

## Reuse

Reuse is the CLI's decision: `assignment dispatch` prints either `continue` with a warm agent id and the text to send, or a spawn. For `continue`, resume that agent and send the text. The CLI continues an idle specialist of the same role, model and effort whose context is relevant, and never one a review must be independent from. You only obey.

## Stopping and resuming

Honor cancellation or loss of authorization promptly with the host’s stop control. When a new requirement conflicts, stop or redirect only the affected work. Let valid work finish when repair costs less than a restart. Close stopped work with `--outcome stopped`.

After a resume or compaction, `reconcile` is in context: continue from it, and close as `interrupted`, in that turn, every Running Assignment whose agent is not running (an ended session, an unreachable agent id or a reconcile report with no live agent confirms it). Never leave one Running with no live agent. <!-- O22 -->
