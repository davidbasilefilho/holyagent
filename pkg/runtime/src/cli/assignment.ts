import {
  addAssignmentCouncilStep,
  CouncilStep,
  withNeutralResult,
} from "@holyagent/core/domain/council.ts"
import { CLAUDE_WORDS, type HostWords } from "@holyagent/core/domain/host.ts"
import { raiseTier } from "@holyagent/core/domain/lifecycle.ts"
import { RoleTask } from "@holyagent/core/domain/route.ts"
import { Effect } from "effect"

import { launchTransition } from "./agent-launch.ts"
import { requiredFlag } from "./args.ts"
import { coreCommand, USAGES } from "./core.ts"
import {
  ASSIGNMENT_RUN_FLAGS,
  ASSIGNMENT_RUN_NOTES,
  ASSIGNMENT_RUN_USAGE,
  COUNCIL_RUN_NOTES,
  runAssignmentMember,
} from "./council-run.ts"
import { COUNCIL_OUTPUT_NOTE, COUNCIL_STEP_NOTES, COUNCIL_STEP_SHAPE } from "./council-step.ts"
import type { Call, Command } from "./types.ts"
import { councilView, present } from "./views.ts"

// The launch transition lives apart from the command table so the Pi extension, which runs on
// Node inside Pi, records launches without loading the commands.
export { launchTransition, PLUGIN_NAMESPACE } from "./agent-launch.ts"

const DRAFT_SHAPE = `{roleTask: ${RoleTask.literals.join("|")}, role?: text, objective, minutes?: number, scope?: [text], constraints?: [text], criteria: [text or {text, blocking, dimension: behavior|regressions|tests|scope|style|repo-standards}], evidence?: [label], ownershipPaths?: [path], operationalResources?: [{kind: local-path, target: absolutePath}], dependencies?: [assignmentId], independentFrom?: [assignmentId], followUpOf?: assignmentId, serves?: [goalCriterionId], screen?: boolean, intentId?, intentRevision?}`

const DRAFT_NOTES: ReadonlyArray<string> = [
  "required: roleTask, objective and criteria; unknown fields are refused",
  "role: the role the agent will have, in your own words, as `<role name>` or `<role name> for <focus>` (`security reviewer for the setup undo paths`); roleTask still routes the work. It is kept with the Assignment as a name, the kind of work (from the route) and the focus, and shown by status, list and show; absent, it is derived from roleTask",
  "minutes: how long the work should take. The brief then says it with the time it is read, and closing prints how long the work took beside it. Without it a dispatch takes the aim from how long the last finished Assignments of the role task took, when there are at least 5, and `aim` says so",
  "serves: the Intent's goal criteria (c1, c2...) this Assignment is meant to advance; an id the Intent does not hold is refused, and accepting it needs report evidence for each served criterion by its id or text",
  "evidence labels are answered by the specialist by name; keep them few and observable (checks-run, changed-paths, diff-file)",
  "screen: true when the Assignment needs to see or drive a screen (a desktop app, a real browser, the page shown in T3); its specialist then gets the computer-use, browser-use and T3 preview tools, and under the Codex provider runs on GPT-6.3 Astra at medium or higher effort. Pi host only; the dispatch prints the agent to launch, whose name ends in -screen",
  'ownershipPaths: relative portable paths, or "." for the whole work tree, that must not overlap a Running writer\'s in the same work tree; dependencies must be accepted at the live revision; a review names the work it must be independent from in independentFrom; a repair or follow-up sets followUpOf',
  "a writer needs ownershipPaths or operationalResources; an operational target is an absolute local path outside known worktrees, or a worktree's root or files (a linked worktree of the repository; the root itself is allowed, never .git, which holds the state worktree, or .holyagent), and an operational writer waits only for a Running writer whose operational targets or owned files, in any work tree, overlap its targets",
]

const LIST_FIELDS =
  "scope, constraints, criteria, evidence, ownershipPaths, operationalResources, dependencies, independentFrom, serves"

const EDIT_SHAPE = `{objective?, role?: text, <list>?: {add?: [item], remove?: [position|exactText], replace?: [{at: position, with: item}]}, followUpOf?: assignmentId|null, screen?: boolean} where <list> is ${LIST_FIELDS}; an item is text, a criterion {text, blocking, dimension}, an operational resource {kind: local-path, target: absolutePath}`

const EDIT_NOTES: ReadonlyArray<string> = [
  "only a Ready Assignment of an open Intent, at its live revision, can be edited: once dispatched it is what its agent was briefed with and what its acceptance is judged against, so a Running or finished one is refused (stop it and plan a follow-up with followUpOf), and so is one planned against an older revision, which can no longer be dispatched",
  "every field and list item is edited on its own, several in one call, applied together or not at all; give only what changes. A list takes add (appended in order), remove (a number is a position counted from 1, a string is the item's exact text) and replace (the item at a position); positions refer to the list as it was before the call. An edit that names an item twice, a position outside the list, a text that matches none or several, or changes nothing is refused",
  "the record keeps every rule a new one does (a writer needs an ownership path or operational resource, unique criteria and evidence labels, known served criteria and related Assignments), and an Assignment cannot depend on itself or on one that depends on it; the criteria cannot be emptied",
  "never edited, and refused with the reason: id, roleTask, intentId, intentRevision, slug, state, specialist, result, acceptance, snooze, council and createdAt; state moves through dispatch, start, record, close and accept, and a different role, Intent or revision needs a new Assignment",
]

const WORK_TREE_NOTE =
  "--work-tree <path> names the work tree the Assignment's work belongs in when it is not the one the command runs in: the brief, the ownership paths and the check for a conflicting Running writer then use it. It is the top folder of a work tree, of this repository or of another that the work needs a change in; the state and the Intent in use still come from the folder the command runs in, and a commit in another repository is made there. Absent, the one an earlier dispatch of the same Assignment named is used, else the command's own"

const DISPATCH_NOTES: ReadonlyArray<string> = [
  "a new draft with roleTask Worker.implementation and no decides is created and started as Worker.mechanical (light tier), with `why` saying so; pass `decides` (text) to keep Worker.implementation and append `Left to you to decide: <text>` as the last paragraph of its objective. On any other role `decides` is only appended to the objective. An existing Assignment dispatched with `id` keeps its role",
  "a JSON array in place of the object starts several in one call, in order: each item is `{id}` or a new draft, and the result is `dispatched`, `launches` (one row per Assignment, with the fields a single dispatch prints and its `prompt`) and `failed` rows (item, id, tag, message) for any that could not start; when none could start, the first refusal is the result. Launch each row's prompt as a single dispatch's. A role given as the task alone (`implementation`) is read as `Worker.implementation` when only one role has it",
  "the brief names the absolute path and branch of the work tree the dispatch ran from as the only place to read, edit and run commands, and gives ownership paths as absolute paths under it; dispatch from the work tree the Assignment's work belongs in, or name it with --work-tree",
  "provider: in a T3 Code thread only, the provider the user asked for (claude, codex, agy or a name from the `providers` a dispatch prints); absent, dispatch chooses by what the role needs and each plan's use against its reset",
  COUNCIL_OUTPUT_NOTE,
  "a writer is dispatched only within the machine's budget, which the command derives when it runs from the logical cores, free memory, the cores busy in a short CPU sample (the load average where the system gives no CPU times) and the heavy checks under the lease; over it the Assignment stays Ready (a new draft is saved as Ready under the id the message names), the command exits 3 with OverBudget and says why and what to wait for, and a session on any machine can dispatch it later by id. Reviews are never held back. Nothing about the machine is stored",
]

// A host without a workflow tool (Codex) launches every specialist straight through its agent tool.
const launchRoute = (words: HostWords) =>
  words.workflowTool === undefined
    ? `to the ${words.agentTool} tool`
    : `as the prompt of its agent() in your inline workflow script first, to the ${words.agentTool} tool only when ${words.workflowsUnavailable}`

const dispatchOutput = (words: HostWords) => ({
  output: `TOON fields (id, state, agent, model, effort, workTree), then a line \`prompt:\` alone, then a two-line specialist prompt that names the brief file the full Assignment was written to; pass that text as it is: ${launchRoute(words)}. The brief itself is never printed: the specialist reads it with the ${words.readTool} tool${words.launchNote === undefined ? "" : `. ${words.launchNote}`}`,
})

const recordHelp = (words: HostWords) => ({
  summary: `Record the launch of a dispatched Assignment${words.workflowAgentPrefix === undefined ? "" : ` (a workflow's agent as ${words.workflowAgentPrefix}<run-id>/<id>)`}, or roll it back when the launch failed`,
  notes: [
    `the agent id is in the ${words.agentTool} result; --failed returns the Assignment to Ready`,
    "the record keeps what the launch ran as: its base agent (tier and kind), the model of the tier (opus included) and the effort. --type names the agent type that was launched (`heavy-writer`) and --effort the level it passed (low, medium, high, xhigh or max; absent, the agent file's own)",
    words.recordNote,
    "recording the agent already recorded for the Assignment, without --type or --effort, changes nothing and writes no state commit, so a record that may have been made is safe to repeat",
    ...(words.agentIdNote === undefined ? [] : [words.agentIdNote]),
  ],
})

const closeNotes = (words: HostWords): ReadonlyArray<string> => [
  "pass the report through a quoted heredoc so it stays intact, or take the agent's own with --from-agent (Claude Code, and any host for a T3 Code thread): the command reads the final report of the Assignment's recorded agent from its transcript, or the one its T3 Code thread saved when it ended, so nothing is retyped and --accept matches the original evidence. It refuses, naming why, when no agent is recorded or found by its prompt, the transcript is missing (a workflow's agent has none) or the agent has returned no final report yet; a non-success outcome then closes without a report",
  "--accept applies to success only and reads the last `evidence:` block: one `<criterion text or evidence label>: <support>` line per blocking criterion and per required label. The text before the colon matches the criterion, or its label (the criterion's text before its first colon, unless two criteria share it), ignoring case, spacing, trailing punctuation, a leading `[blocking]` and a trailing `(dimension)`; a support may continue on indented lines below its entry. A criterion is also named by its number in the brief (`1`, `#1`, `criterion 1`), by the start of its text when that start fits no other criterion, or by its meaning when its content words fit exactly one criterion clearly more than any other; an ambiguous line matches none. Evidence for a different criterion matches nothing, and every blocking criterion and required label still needs its own line with a support: a refusal lists the criteria left uncovered by number and the report lines that matched nothing. A goal criterion the Assignment serves needs a line too, by its id (c1) or its text (a bare number never names a goal criterion). Accept only support you judge true",
  `an evidence gap (InsufficientAcceptance) records nothing: get the missing support for the report, then close again with the corrected report, or when the Assignment is already Succeeded and not accepted, close it as success again or run \`assignment accept <id> --rationale <text> --report\` with the corrected report on stdin${words.workflowTool === undefined ? "" : "; for a workflow agent, draft a follow-up with followUpOf"}`,
  `outcomes: success; failure (the work failed); errored (the agent died or returned no report); interrupted (its agent is gone after a resume or compaction); stopped (you stopped it); a word that means one (\`accepted\`, \`done\`, \`cancelled\`) is read as it. A report ${words.workflowTool === undefined ? "" : "from an inline workflow script "}is the specialist's own text: pass it verbatim on stdin, with --report-json only for a JSON report object`,
]

const createSummary = (words: HostWords) =>
  `Plan an Assignment as Ready without starting it (for plan${words.workflowTool === undefined ? "" : " and workflows"})`

const closeInput = (words: HostWords) =>
  `the specialist's report as raw text. Required for success; optional for the other outcomes, which store the outcome name when it is empty. With --accept it ends with \`evidence:\` and one \`<criterion or evidence label>: <support>\` line per blocking criterion and required label. With --report-json it is a JSON report object${words.workflowTool === undefined ? "" : " returned by an agent() that was given a schema"} ({status: done|partial|blocked, changed_paths, checks: [{command, exit}], blockers, notes, evidence: [{key, support}]}), which is stored as the text of such a report (fields beyond these are kept in it)`

const reportsSummary = (words: HostWords) =>
  words.journal === undefined
    ? "Not available under this host, which has no workflow journal: pass each report to assignment close"
    : `Write the results of a ${words.journal} to report files named by Assignment id, and list them`

const reportsNotes = (words: HostWords): ReadonlyArray<string> =>
  words.journal === undefined
    ? []
    : [
        "the journal is the run's journal.jsonl: `started` entries (key, agentId, label) and `result` entries (key, agentId, result) joined by key; label each agent() with its Assignment id so its report lands in <id>.md",
        "reports go to holyagent/reports in the git common directory (local/reports of the state folder outside git), beside the briefs; a repeated label keeps its last result; closing the Intent removes the brief and report files of its Assignments. Read a report there, or close from it: `assignment close <id> --outcome success --accept <rationale> < <report-file>`",
        "a journal line that is not JSON, or a started or result entry without its fields, refuses the whole journal and writes nothing",
        ...(words.reportsNote === undefined ? [] : [words.reportsNote]),
      ]

const RAISE_USAGE = "assignment raise <id...> --reason <text>"

const COUNCIL_USAGE = "assignment council <id> [--input <json>]"

const REPORTS_USAGE = "assignment reports <journal.jsonl>"

/** Records the launch of a Running Assignment under the state lock (see {@link launchTransition}). */
export const recordLaunch = (
  update: Call["update"],
  id: string,
  agentId: string | undefined,
  launchedAs?: { readonly type: string | undefined },
) =>
  update((snapshot) => launchTransition(snapshot, id, agentId, launchedAs)).pipe(
    Effect.map(({ assignment }) => assignment),
  )

/** The `assignment` commands. */
export const ASSIGNMENT_COMMANDS: ReadonlyArray<Command> = [
  {
    path: ["assignment", "create"],
    usage: "assignment create [--input <json>] [--id-only]",
    summary: createSummary(CLAUDE_WORDS),
    forHost: (words) => ({ summary: createSummary(words) }),
    input: DRAFT_SHAPE,
    notes: [
      "the draft rules are under assignment dispatch",
      '--id-only prints the new id alone on one line, so a shell step that only needs it takes it from the same call: `id=$(holyagent-cli assignment create ... --id-only) && holyagent-cli assignment dispatch --id "$id"`',
    ],
    flags: { input: "string", "id-only": "boolean" },
    positionals: 0,
    core: true,
    run: coreCommand("assignment create"),
  },
  {
    path: ["assignment", "update"],
    formerly: "assignment edit",
    usage: "assignment update <id> [--input <json>] [--full]",
    summary:
      "Edit a Ready Assignment field by field, single list items included, without resending the record",
    input: EDIT_SHAPE,
    notes: [
      ...EDIT_NOTES,
      "prints the id, state, revision and the fields edited; --full prints the whole record, as assignment show --full does",
    ],
    flags: { input: "string", full: "boolean" },
    positionals: 1,
    core: true,
    run: coreCommand("assignment update"),
  },
  {
    path: ["assignment", "dispatch"],
    usage: "assignment dispatch [--input <json>] [--work-tree <path>]",
    summary:
      "Start an Assignment, or several in one call, and print the agent, model and effort to launch each with, and its prompt. A new draft is created and started in one step",
    input: `{id, workTree?: path, provider?: text} for a Ready Assignment, or a new draft ${DRAFT_SHAPE} with optional decides: text, workTree and provider; or an array of either to start several`,
    ...dispatchOutput(CLAUDE_WORDS),
    forHost: dispatchOutput,
    notes: [
      ...DRAFT_NOTES,
      'dispatching a Ready Assignment takes {"id": "<id>"}',
      ...DISPATCH_NOTES,
      WORK_TREE_NOTE,
    ],
    flags: { input: "string", "work-tree": "string" },
    positionals: 0,
    core: true,
    run: coreCommand("assignment dispatch"),
  },
  {
    path: ["assignment", "start"],
    usage: "assignment start <id> [--work-tree <path>]",
    summary:
      "Start a Ready Assignment as direct work of the root: no brief, agent or launch to record. Close it with evidence like delegated work",
    notes: [
      "the same checks as dispatch apply (revision, dependencies, ownership against Running writers)",
      WORK_TREE_NOTE,
      "close it with the root's own report (assignment close <id> --outcome success --accept <rationale>); an independent review is a separate Assignment that names this one in independentFrom",
    ],
    flags: { "work-tree": "string" },
    positionals: 1,
    core: true,
    run: coreCommand("assignment start"),
  },
  {
    path: ["assignment", "record"],
    usage: USAGES.record,
    ...recordHelp(CLAUDE_WORDS),
    forHost: recordHelp,
    flags: { agent: "string", type: "string", effort: "string", failed: "boolean" },
    positionals: 1,
    core: true,
    run: coreCommand("assignment record"),
  },
  {
    path: ["assignment", "raise"],
    usage: RAISE_USAGE,
    summary:
      "Record why a Running Assignment launches above the tier dispatch printed, before the launch",
    notes: [
      "the agent and effort dispatch prints are where a launch starts: go to a higher tier when the work is open-ended (a design with trade-offs across components, a cause with no lead, a performance target with no known approach), when a miss is costly (a security-relevant review) or when an attempt fell short, never from caution alone. On Claude Code `heavy` is the model of `default` with more thought, so launch it rather than raise the effort of a `default` launch",
      "the reason is kept on the Assignment beside the dispatched and the launched tier; it only informs and blocks nothing; a repeat replaces the reason",
      "only a Running Assignment with a specialist can take one; direct work has no launch",
    ],
    flags: { reason: "string" },
    positionals: 1,
    repeats: true,
    run: (call) =>
      Effect.gen(function* () {
        const reason = yield* requiredFlag(call.args, "reason", RAISE_USAGE)
        const raised = yield* Effect.forEach(call.args.positionals, (id) =>
          call
            .update((snapshot) => raiseTier(snapshot.project, id, { reason }))
            .pipe(
              Effect.map(({ assignment }) => ({
                id: assignment.id,
                state: assignment.state,
                dispatchedTier: assignment.specialist?.dispatchedTier,
                raiseReason: assignment.specialist?.raiseReason,
              })),
            ),
        )
        const [first] = raised
        return present(raised.length === 1 && first !== undefined ? first : { raised })
      }),
  },
  // Before the bare `assignment council`, whose path is a prefix of it: the first match runs.
  {
    path: ["assignment", "council", "run"],
    usage: ASSIGNMENT_RUN_USAGE,
    summary:
      "Run a council member in its own harness as a review of the Assignment's work or as its delegate, record the step and print its answer",
    notes: [...COUNCIL_RUN_NOTES, ...ASSIGNMENT_RUN_NOTES],
    flags: ASSIGNMENT_RUN_FLAGS,
    positionals: 1,
    run: runAssignmentMember,
  },
  {
    path: ["assignment", "council"],
    usage: COUNCIL_USAGE,
    summary:
      "Record one run of a council member (delegate, review or opine) on an Assignment, from the step it was asked to run",
    input: COUNCIL_STEP_SHAPE,
    notes: [
      ...COUNCIL_STEP_NOTES,
      "any Assignment takes a step, whatever its state, since a member may work around it at any point; this is the only way an Assignment's council list grows, and assignment update refuses it",
    ],
    flags: { input: "string" },
    positionals: 1,
    run: (call) =>
      Effect.gen(function* () {
        const step = yield* call.input(CouncilStep)
        const id = call.args.positionals[0] ?? ""
        const { assignment } = yield* call.update((snapshot, reports) =>
          addAssignmentCouncilStep(snapshot.project, id, withNeutralResult(step, reports)),
        )
        return present({
          id: assignment.id,
          state: assignment.state,
          council: councilView(assignment.council),
        })
      }),
  },
  {
    path: ["assignment", "close"],
    usage: USAGES.close,
    summary:
      "Finish an Assignment with the specialist's report on stdin; --accept also accepts it from the report's evidence block",
    input: closeInput(CLAUDE_WORDS),
    notes: closeNotes(CLAUDE_WORDS),
    forHost: (words) => ({ input: closeInput(words), notes: closeNotes(words) }),
    flags: {
      outcome: "string",
      accept: "string",
      "report-json": "boolean",
      "from-agent": "boolean",
    },
    positionals: 1,
    core: true,
    run: coreCommand("assignment close"),
  },
  {
    path: ["assignment", "accept"],
    usage: USAGES.accept,
    summary:
      "Accept a Succeeded Assignment later from its stored report, or from a corrected report on stdin with --report, or carry its acceptance forward to a newer revision",
    notes: [
      "--report reads a corrected report from stdin (the same `evidence:` block `close --accept` reads) and stores it in place of the old one, also for an Assignment that was accepted already; nothing is stored if the evidence is short",
      "--carry-forward accepts, at the live revision, work that finished at an earlier one and still holds; the rationale says why",
      "when a later change touched the files it established, a bounded validation Assignment reassesses it first",
    ],
    flags: { rationale: "string", "carry-forward": "boolean", report: "boolean" },
    positionals: 1,
    core: true,
    run: coreCommand("assignment accept"),
  },
  {
    path: ["assignment", "reports"],
    // Codex records no workflow journal to read reports from.
    hosts: ["claude", "pi"],
    usage: REPORTS_USAGE,
    summary: reportsSummary(CLAUDE_WORDS),
    forHost: (words) => ({ summary: reportsSummary(words), notes: reportsNotes(words) }),
    output:
      "TOON: `reports` rows of id, path and words, one per Assignment id, and `notAssignmentIds` rows of label and agentId for results whose label is not an Assignment id (not written)",
    notes: reportsNotes(CLAUDE_WORDS),
    flags: {},
    positionals: 1,
    state: "peek",
    core: true,
    run: coreCommand("assignment reports"),
  },
  {
    path: ["assignment", "brief"],
    // The other hosts let a specialist read the brief's file.
    hosts: ["agy"],
    usage: "assignment brief <id>",
    summary: "Print the brief of a dispatched Assignment, for the specialist that works on it",
    output: "the text of the brief, as it is",
    flags: {},
    positionals: 1,
    core: true,
    run: coreCommand("assignment brief"),
  },
  {
    path: ["assignment", "show"],
    usage: "assignment show <id> [--full]",
    summary:
      "Show one Assignment as a line, with its role and launch (unknown for a record made before they were kept); --full shows everything",
    notes: [
      "`spend` is what its agent used, measured from the agent's transcript when the Assignment closed under Claude Code: input, cache read, cache write and output tokens, calls and the API-equivalent cost (list prices, not a bill); absent when nothing was measured",
    ],
    flags: { full: "boolean" },
    positionals: 1,
    core: true,
    run: coreCommand("assignment show"),
  },
  {
    path: ["assignment", "list"],
    usage: USAGES.list,
    summary:
      "List the Assignments of the Intent in use, a line each; --all lists every Intent's, --role keeps those whose role name or focus has the words, --kind those of a kind of work, --full shows everything",
    flags: { state: "string", all: "boolean", role: "string", kind: "string", full: "boolean" },
    positionals: 0,
    core: true,
    run: coreCommand("assignment list"),
  },
]
