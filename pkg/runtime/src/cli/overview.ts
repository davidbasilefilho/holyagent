import { reconcileRows, statusFrom } from "@holyagent/core/api/status-views.ts"
import { CLAUDE_WORDS, type HostWords } from "@holyagent/core/domain/host.ts"
import type { Snapshot } from "@holyagent/core/state/store.ts"
import { readOpenState } from "@holyagent/core/state/store.ts"
import { Effect } from "effect"

import { coreCommand } from "./core.ts"
import { COUNCIL_OUTPUT_NOTE } from "./council-step.ts"
import type { Command } from "./types.ts"

/**
 * The open Intents and the work waiting on the root, as `status` prints them: the Running and
 * unaccepted Assignments of the Intent in use, and a count of each for every other open Intent.
 */
export const statusOf = (directory: string) => readOpenState(directory).pipe(Effect.map(statusFrom))

const reconcileFrom = ({ project }: Snapshot, words: HostWords) =>
  reconcileRows(project.assignments, words, project.intents)

/**
 * The status and the reconcile result from one read of the state, for a session that resumes. With
 * the `words` of a host the reconcile result names that host's tools (Claude's by default).
 */
export const resumeOf = (directory: string, words: HostWords = CLAUDE_WORDS) =>
  readOpenState(directory).pipe(
    Effect.map((snapshot) => ({
      status: statusFrom(snapshot),
      reconcile: reconcileFrom(snapshot, words),
    })),
  )

/**
 * What the output of `plan` means, for the `plan` help. The root workflow and dispatch text own how
 * to write, run, record and close a workflow; these notes name only what the command prints.
 */
const planNotes = (words: HostWords): ReadonlyArray<string> => [
  ...planActionNotes(words),
  COUNCIL_OUTPUT_NOTE,
]

const planActionNotes = (words: HostWords): ReadonlyArray<string> =>
  words.workflowTool === undefined
    ? [
        "`subagent` launches the `assignments` directly, together when `parallel` is true. Use `assignment dispatch` for each agent and prompt",
        ...(words.launchNote === undefined ? [] : [words.launchNote]),
      ]
    : [
        "`workflow` coordinates multiple launches: `assignments` are the ids in run order, a writer followed by the review of its work. Use `assignment dispatch` for each agent, model, effort and prompt. A single new Assignment uses a direct agent launch, even when workflows are available",
        ...(words.launchNote === undefined ? [] : [words.launchNote]),
        `\`fallback\` is the same work as direct subagents, for a session where ${words.workflowsUnavailable}: its writers launch together, and the \`afterwards\` reviews launch once the writers they depend on are terminal`,
      ]

const planSummary = (words: HostWords) =>
  `Choose ${words.workflowTool === undefined ? "direct agents" : "direct agents or a workflow"} for the Ready Assignments of the Intent in use`

/** The `plan`, `status` and `reconcile` commands. */
export const OVERVIEW_COMMANDS: ReadonlyArray<Command> = [
  {
    path: ["plan"],
    usage: "plan",
    summary: planSummary(CLAUDE_WORDS),
    notes: planNotes(CLAUDE_WORDS),
    forHost: (words) => ({ summary: planSummary(words), notes: planNotes(words) }),
    flags: {},
    positionals: 0,
    core: true,
    run: coreCommand("plan"),
  },
  {
    path: ["status"],
    usage: "status",
    summary:
      "Summarize the open Intents and the work waiting on the root: the Running, unaccepted and stale Ready Assignments of the Intent in use, and counts for the other open Intents; in a claude.ai cloud session whose primary checkout is on a detached HEAD or on a branch other than the one it started on, a `notice` that says so",
    notes: [
      "the Intent in use shows the first lines of its status and, as `statusAt`, when it was written; `intent show --status` prints all of it",
      "each Intent row also carries `spend` once an Assignment of it was measured: the tokens its agents used, their calls and the API-equivalent cost (list prices, not a bill)",
    ],
    flags: {},
    positionals: 0,
    core: true,
    run: coreCommand("status"),
  },
  {
    path: ["reconcile"],
    usage: "reconcile",
    summary:
      "List the Running Assignments with their agent ids and stale Ready Assignments from older revisions, to settle after a resume",
    flags: {},
    positionals: 0,
    // Reads the host alone, not the whole config: a bad workflows setting must not refuse it.
    core: true,
    run: coreCommand("reconcile"),
  },
]
