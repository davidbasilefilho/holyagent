Use a workflow when it helps coordinate multiple Assignments and the requested routes support it. Use `assignment create`, then `plan`, then write the script inline. Using this agent is the opt-in to Workflow; the existing permission checks still apply.

- It opens with a literal `export const meta = { name, description }`: no variables, calls or interpolation.
- It calls `agent()` once per Assignment with the `prompt` value from `assignment dispatch` and `{ agentType: "holyagent:<agent>", model, effort, label: "<Assignment id>" }`. Model and effort are as printed and identical within a phase. It passes no `schema`, so the call returns the specialist's own report.
- It runs the Assignments through `pipeline()`, which has no barrier; use `parallel()` only where a stage needs every earlier result. A review stage follows the writers it reviews, as `plan` pairs them.
- It returns only `{ done: [ids] }`, the Assignments whose agent returned a report; the reports stay out of the Workflow result and your context.

An inline script runs without a permission prompt only when all of these hold:

- every `agent()` passes a string-literal `agentType` of a holyagent specialist;
- the call carries only `script` and `args`;
- the options are only `agentType`, `model`, `effort`, `label` and `phase`;
- the script stays plain (workflow globals, declared names, ordinary built-ins) and uses none of: computed member access beyond `x[0]`, a regular expression, a class, `new`, `this`, a shadowing declaration, a `while` or `do` loop, a `for` loop that is not counted over literal bounds, recursion, a function used as a value, an array given a length or a sparse index, a value used twice to build a bigger one, a `for…of` loop that adds to the array it walks, passes over data nested deep, `repeat`, `padStart` or `padEnd` on anything but a short literal, `Promise.race`.

Anything else (another or computed agent type, no `agentType`, `workflow()`, `scriptPath`, `name`, a resume) asks the user.

After launch, record each entry with `assignment record <id> --agent workflow:<run-id>/<id>`. After completion, `holyagent-cli assignment reports <journal.jsonl>` writes reports by label; the notice names the journal in its diagnostics as `<transcript dir>/journal.jsonl`. Close each Assignment with `--report-file`. An Assignment it does not list returned no result and has no running agent; a workflow agent cannot be messaged, so close it with `--outcome errored` once the run has completed, without further confirmation.

Start a single specialist directly. When the workflow tool is unavailable or a route requires direct launches, start the ready writers with the host's agent tool and launch each dependent review after its writers finish. Resume a warm specialist when `plan` names one in `continues`.

A progress or activity notice from a running specialist is not its completion: an Assignment is done when its report arrives.

After ready independent work, respond to completion, submitted input or a supported bounded wait timeout. Do not poll or send status nudges. Use native steering for a material correction or handoff within authorization. A wake that changes nothing needs no more than a short status.
