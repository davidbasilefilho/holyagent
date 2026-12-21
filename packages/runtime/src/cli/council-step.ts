/** The shape of a council step as `assignment council` and `intent council` take it. */
export const COUNCIL_STEP_SHAPE =
  "{member: claude|pi|codex, role: delegate|review|opine, launch: {host: <member>, provider, model, effort, profile: normal|fast, evidenceRevision?}, startedAt: <UTC time>, finishedAt?: <UTC time>, outcome: accepted|rejected|failed|stopped, result: text}"

/** The help lines the two council commands share. */
export const COUNCIL_STEP_NOTES: ReadonlyArray<string> = [
  "a council step is one run of a member, which is another integration's model run in its own harness (never root, never a dispatcher): member is that integration, role what it did (delegate does the work, review checks it, opine helps decide direction), launch the model and effort it was asked to run (launch.host is the member; take the values from the council list of plan or dispatch), outcome how the root judged it (accepted, rejected, failed or stopped) and result what came back or why it failed",
  "the step is appended to the record and nothing else of it changes; unknown fields are refused. Times are UTC, such as 2026-01-02T03:04:05.000Z",
]

/**
 * What `plan` and `assignment dispatch` print of the council while it is on, for their help: the
 * resolved launch of each member that can take part, and the members left out.
 */
export const COUNCIL_OUTPUT_NOTE =
  "with the council on (council.enable in your own config), `council` lists a row for each member that can take part and each role it may take: member, role, assignment (none for opine), provider, model and effort, which are what that member's integration has configured for the equivalent role (delegate the Assignment's own row, review the matching Reviewer row, opine the root row), and `councilSkipped` lists each configured member left out, with the reason (it is the root's integration, switched off or not logged in). Both lists are apart from the routing of this host; a member runs in its own harness, and the root records each run with `assignment council` or `intent council`"

/** The flags that carry a council step on the agent CLI, which takes no JSON. */
export const COUNCIL_STEP_FLAGS =
  "--member <claude|pi|codex> --role <delegate|review|opine> --provider <name> --model <name> --effort <level> [--profile <normal|fast>] --started-at <UTC time> [--finished-at <UTC time>] --outcome <accepted|rejected|failed|stopped> --result <text>"

/** The help lines of {@link COUNCIL_STEP_FLAGS}, shared by the two council commands. */
export const COUNCIL_FLAG_NOTES: ReadonlyArray<string> = [
  "a council step is one run of a member, which is another integration's model run in its own harness (never root, never a dispatcher): --member is that integration, --role what it did (delegate does the work, review checks it, opine helps decide direction), --provider, --model and --effort the launch it was asked to run (take them from the council list of plan or dispatch; the launch's host is the member, and --profile is normal unless the run used fast), --outcome how you judged it and --result what came back or why it failed",
  "the step is appended to the record and nothing else of it changes. Times are UTC, such as 2026-01-02T03:04:05.000Z; leave out --finished-at for a run that has not ended",
]
