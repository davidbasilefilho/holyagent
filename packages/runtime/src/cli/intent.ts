import { addIntentCouncilStep, CouncilStep } from "@holyagent/core/domain/council.ts"
import type { Intent } from "@holyagent/core/domain/intent.ts"
import { droppableBranches, pullsOf } from "@holyagent/core/domain/links.ts"
import { findIntent } from "@holyagent/core/domain/project.ts"
import {
  MAX_SNOOZE_STOPS,
  parkIntent,
  resumeIntent,
  snoozeAssignment,
  snoozeIntent,
} from "@holyagent/core/domain/reminder.ts"
import { DROP_WINDOW_MS, markDrop } from "@holyagent/core/state/drops.ts"
import { readOpenState, type Snapshot } from "@holyagent/core/state/store.ts"
import { gitMaybe } from "@holyagent/core/vcs/git.ts"
import { Clock, Effect } from "effect"

import { type Parsed, requiredFlag, userAnswerFlag } from "./args.ts"
import { coreCommand } from "./core.ts"
import {
  COUNCIL_RUN_NOTES,
  INTENT_RUN_FLAGS,
  INTENT_RUN_NOTES,
  INTENT_RUN_USAGE,
  runIntentMember,
} from "./council-run.ts"
import { COUNCIL_STEP_NOTES, COUNCIL_STEP_SHAPE } from "./council-step.ts"
import { NoActiveIntent, Usage } from "./errors.ts"
import type { Command } from "./types.ts"
import { assignmentView, byId, councilView, intentView, oneLine, present } from "./views.ts"

/**
 * The repository's default branch where Git knows it: the one `origin/HEAD` names and
 * `init.defaultBranch`. A catch-up never deletes it as the clean-up of a task.
 */
const defaultBranches = Effect.gen(function* () {
  const remote = (yield* gitMaybe([
    "symbolic-ref",
    "-q",
    "--short",
    "refs/remotes/origin/HEAD",
  ]))?.replace(/^origin\//, "")
  const initial = yield* gitMaybe(["config", "--get", "init.defaultBranch"])
  return [remote, initial].filter((name): name is string => name !== undefined && name !== "")
})

const SHIP_VALUES = "<version>|future|whenever"

const openIntents = (snapshot: Snapshot) =>
  byId(snapshot.project.intents.filter((intent) => intent.state === "Open"))

/**
 * The open Intent a command works on: the one this work tree put in use, else the only open one;
 * undefined when neither holds.
 */
const chosenIntent = (snapshot: Snapshot): Intent | undefined => {
  const open = openIntents(snapshot)
  return (
    open.find((intent) => intent.id === snapshot.activeIntent) ??
    (open.length === 1 ? open[0] : undefined)
  )
}

/** The id of the Intent in use, as {@link resolveIntent} would pick it. */
export const intentInUse = (snapshot: Snapshot): string | undefined => chosenIntent(snapshot)?.id

/**
 * The Intent a command works on: the one in use in this work tree, else the only open one. With
 * none open, or several open and none in use, the command fails listing the open ones, so it never
 * guesses.
 */
export const resolveIntent = (snapshot: Snapshot): Effect.Effect<Intent, NoActiveIntent> => {
  const chosen = chosenIntent(snapshot)
  return chosen === undefined
    ? Effect.fail(
        new NoActiveIntent({
          open: openIntents(snapshot).map(({ id, objective }) => ({
            id,
            objective: oneLine(objective),
          })),
        }),
      )
    : Effect.succeed(chosen)
}

const nowIso = Clock.currentTimeMillis.pipe(Effect.map((ms) => new Date(ms).toISOString()))

const SNOOZE_USAGE = "intent snooze [id] --stops <n> --user-answer <the user's words>"
const COUNCIL_INTENT_USAGE = "intent council [id] [--input <json>]"
const ASSIGNMENT_SNOOZE_USAGE =
  "assignment snooze <id> --stops <n> --user-answer <the user's words>"
const PARK_USAGE = "intent park [id] --reason <text> --user-answer <the user's words>"
const DROP_USAGE = "intent drop --user-request <the user's words>"

/**
 * The user's own words that approved a snooze or a park. The command refuses without them, so the
 * root cannot silence the reminder on its own: it has to ask the user and quote the answer.
 */
const userAnswer = (args: Parsed, usage: string) => {
  const answer = userAnswerFlag(args)
  return answer === undefined
    ? Effect.fail(
        new Usage({
          message:
            "Missing --user-answer: the reminder is silenced only with the user's approval, in their words",
          hint: `Ask the user with your question tool, then pass their answer. Usage: holyagent-cli ${usage}`,
        }),
      )
    : Effect.succeed(answer)
}

/** The number of idle stops the user chose: a whole number from 1 to {@link MAX_SNOOZE_STOPS}. */
const stopsOf = (args: Parsed, usage: string) =>
  requiredFlag(args, "stops", usage).pipe(
    Effect.map(Number),
    Effect.filterOrFail(
      (stops) => Number.isInteger(stops) && stops >= 1 && stops <= MAX_SNOOZE_STOPS,
      () =>
        new Usage({
          message: `--stops is a whole number from 1 to ${MAX_SNOOZE_STOPS}: the idle stops the user chose`,
          hint: `Ask the user how many idle stops to skip. Usage: holyagent-cli ${usage}`,
        }),
    ),
  )

const REMINDER_NOTES: ReadonlyArray<string> = [
  "the end-of-work reminder lists the open Intents and Assignments this session opened or used, when nothing runs; snoozing or parking is for items the user chooses to leave open, and needs their answer in --user-answer",
]

const SHIP_NOTE =
  "ship is when the Intent is meant to ship, exactly one of: a release version such as 0.5.1, future (a later release, not chosen yet) or whenever (no priority, when there is time). It is optional unless the project sets intents.requireShip, in which case intent create without it is refused (ShipRequired) and status marks open Intents that lack it. It is a plan, not a requirement: setting or clearing it (ship: null in the input of intent update) never moves the revision. status, intent show and intent list show it, with the earliest release first"

const GOAL_DRAFT_SHAPE =
  "criteria?: [{text, kind?: metric|check|rubric|observation, threshold?}], additions?: [{text, why: checkable|guardrail, kind?, threshold?}], assumptions?: [text]"

const ITEM_EDIT =
  "{add?: [text], remove?: [position|exactText], replace?: [{at: position, with: text}]}"

const GOAL_NOTES: ReadonlyArray<string> = [
  "goal: criteria are the user's own, additions are yours and need a why; ids c1, c2... go out in order and are never reused; kind defaults to check. Assignments name the criteria they serve with serves: [id], and acceptance needs support for each",
]

/** The `intent` commands. */
export const INTENT_COMMANDS: ReadonlyArray<Command> = [
  {
    path: ["intent", "create"],
    usage: "intent create [--input <json>]",
    summary: "Create an Intent and put it in use",
    input: `{objective, requirements?: [text], ship?: ${SHIP_VALUES}, ${GOAL_DRAFT_SHAPE}}`,
    notes: [SHIP_NOTE, ...GOAL_NOTES],
    flags: { input: "string" },
    positionals: 0,
    state: "create",
    core: true,
    run: coreCommand("intent create"),
  },
  {
    path: ["intent", "show"],
    usage: "intent show [id]",
    summary: "Show an Intent: the one named, else the one in use",
    notes: [
      "`spend` sums what its agents used, as measured when their Assignments closed: tokens, calls and the API-equivalent cost (list prices, not a bill)",
    ],
    flags: {},
    positionals: 1,
    optional: true,
    core: true,
    run: coreCommand("intent show"),
  },
  {
    path: ["intent", "list"],
    usage: "intent list",
    summary: "List every Intent",
    flags: {},
    positionals: 0,
    core: true,
    run: coreCommand("intent list"),
  },
  {
    path: ["intent", "update"],
    usage: "intent update [id] [--input <json>] [--material] [--full]",
    summary:
      "Edit the Intent named, else the one in use; --material moves its revision and makes open work stale",
    input: `{objective?, status?: text, ship?: ${SHIP_VALUES}|null, requirements?: [text], editRequirements?: ${ITEM_EDIT}, ${GOAL_DRAFT_SHAPE}, editAssumptions?: ${ITEM_EDIT}, editCriteria?: [{id, text?, kind?, threshold?}], removeCriteria?: [id]}`,
    notes: [
      "status replaces the Intent's one status (next action, open pull requests, blockers) as a whole and is not material; replace it at each transition instead of logging",
      "--material when requirements, user-visible behavior, architecture, security, contracts, dependencies or deployment change; omit it for clarifications. Open work planned on the old revision is then stale",
      "any change to the goal criteria (add, edit, remove) is material: it needs --material, moves the revision and clears the baseline; editing or removing a user criterion is refused without it. assumptions are not material",
      "requirements replaces the whole list; editRequirements and editAssumptions edit single items without resending it: add appends in order, remove takes a position counted from 1 (a number) or an item's exact text (a string), replace puts a text at a position. Positions refer to the list as it was before the call, several edits go in one call and apply together or not at all, and one that names an item twice, a position outside the list, a text that matches none or several, or changes nothing is refused. requirements with editRequirements is refused as ambiguous",
      "never edited, and refused with the reason: slug, revision (moves with --material and a reopen), state (intent close and reopen), closeReason, createdAt, snooze, parked, council (intent council), goal and baseline (intent baseline)",
      "prints the id, revision, state, the fields edited and the size of each list; --full prints the whole record, as intent show does",
      SHIP_NOTE,
      ...GOAL_NOTES,
    ],
    flags: { input: "string", material: "boolean", full: "boolean" },
    positionals: 1,
    optional: true,
    core: true,
    run: coreCommand("intent update"),
  },
  {
    path: ["intent", "baseline"],
    usage: "intent baseline [id] [--input <json>]",
    summary:
      "Record where the goal criteria stand before the work begins, once per revision, for the Intent named, else the one in use",
    input: "{summary, evidence: path-or-label, sha?}",
    notes: [
      "refused without goal criteria, and when a baseline is already recorded at the live revision; a criteria change clears it and a new revision allows another",
    ],
    flags: { input: "string" },
    positionals: 1,
    optional: true,
    core: true,
    run: coreCommand("intent baseline"),
  },
  {
    path: ["intent", "close"],
    usage: "intent close --reason <text> [--drop <reason>]",
    summary: "Close the Intent in use; --drop cancels its Ready and Running Assignments",
    notes: ["pull before closing: another clone may hold work this one cannot see"],
    flags: { reason: "string", drop: "string" },
    positionals: 0,
    core: true,
    run: coreCommand("intent close"),
  },
  {
    path: ["intent", "reopen"],
    usage: "intent reopen [id]",
    summary: "Reopen a closed Intent at the next revision and put it in use",
    flags: {},
    positionals: 1,
    optional: true,
    core: true,
    run: coreCommand("intent reopen"),
  },
  {
    path: ["intent", "snooze"],
    usage: SNOOZE_USAGE,
    summary:
      "Leave the Intent named, else the one in use, out of the end-of-work reminder for N idle stops, with the user's approval",
    notes: [
      "N is the user's choice, asked at the time; the reminder is back after that many idle stops. A repeat replaces the snooze",
      ...REMINDER_NOTES,
    ],
    flags: { stops: "string", "user-answer": "string" },
    positionals: 1,
    optional: true,
    run: (call) =>
      Effect.gen(function* () {
        const answer = yield* userAnswer(call.args, SNOOZE_USAGE)
        const stops = yield* stopsOf(call.args, SNOOZE_USAGE)
        const at = yield* nowIso
        const id = call.args.positionals[0]
        const { intent } = yield* call.update((snapshot) =>
          Effect.gen(function* () {
            const target =
              id === undefined
                ? yield* resolveIntent(snapshot)
                : yield* findIntent(snapshot.project, id)
            return yield* snoozeIntent(
              snapshot.project,
              target.id,
              { stops, userAnswer: answer },
              at,
            )
          }),
        )
        return intentView(intent)
      }),
  },
  {
    path: ["intent", "park"],
    usage: PARK_USAGE,
    summary:
      "Park the Intent named, else the one in use: it and its Assignments stay out of the end-of-work reminder until resumed, with the user's approval",
    notes: [
      "for a problem the user leaves unsolved on purpose; --reason is the user's reason, and the park shows in intent show and intent list until `intent resume`",
      ...REMINDER_NOTES,
    ],
    flags: { reason: "string", "user-answer": "string" },
    positionals: 1,
    optional: true,
    run: (call) =>
      Effect.gen(function* () {
        const answer = yield* userAnswer(call.args, PARK_USAGE)
        const reason = yield* requiredFlag(call.args, "reason", PARK_USAGE)
        const at = yield* nowIso
        const id = call.args.positionals[0]
        const { intent } = yield* call.update((snapshot) =>
          Effect.gen(function* () {
            const target =
              id === undefined
                ? yield* resolveIntent(snapshot)
                : yield* findIntent(snapshot.project, id)
            return yield* parkIntent(
              snapshot.project,
              target.id,
              { reason, userAnswer: answer },
              at,
            )
          }),
        )
        return intentView(intent)
      }),
  },
  {
    path: ["intent", "resume"],
    usage: "intent resume [id]",
    summary:
      "Resume a parked Intent, the one named, else the one in use, so the end-of-work reminder lists it again",
    flags: {},
    positionals: 1,
    optional: true,
    run: (call) =>
      Effect.gen(function* () {
        const id = call.args.positionals[0]
        const { intent } = yield* call.update((snapshot) =>
          Effect.gen(function* () {
            const target =
              id === undefined
                ? yield* resolveIntent(snapshot)
                : yield* findIntent(snapshot.project, id)
            return yield* resumeIntent(snapshot.project, target.id)
          }),
        )
        return intentView(intent)
      }),
  },
  {
    path: ["intent", "drop"],
    usage: DROP_USAGE,
    summary:
      "Mark the Intent in use as dropped by a catch-up the user asked for, so the destructive-Git prompt skips the branches this Intent made for the next hour",
    notes: [
      "run it once the catch-up has found the work no longer matters, before the clean-up, with the user's catch-up request in --user-request; the output lists the branches that clean-up may touch, frozen at this call, and nothing else is covered: the branches its commits and the pull requests it created recorded, less main, master, dev, the repository's default branch, any recorded pull request's base and another author's branch",
      "the prompt is skipped only for a step whose every target is a listed branch, in this repository (git branch -D, a forced push of that branch); any other destructive Git still asks",
      "the mark ends after an hour, when the Intent closes, reopens or changes materially, and it is per clone",
      "deleting a branch still needs the user to have asked for it",
    ],
    flags: { "user-request": "string" },
    positionals: 0,
    run: (call) =>
      Effect.gen(function* () {
        const request = (yield* requiredFlag(call.args, "user-request", DROP_USAGE)).trim()
        if (request === "")
          return yield* new Usage({
            message: "Missing --user-request: the drop is marked only for what the user asked for",
            hint: `Quote the user's catch-up request. Usage: holyagent-cli ${DROP_USAGE}`,
          })
        const snapshot = yield* readOpenState(call.directory)
        const intent = yield* resolveIntent(snapshot)
        const branches = droppableBranches(
          snapshot.links,
          intent.id,
          yield* defaultBranches.pipe(Effect.provide(call.vcs)),
        )
        yield* markDrop(call.directory, intent, request, branches)
        return present({
          intent: intent.id,
          revision: intent.revision,
          branches,
          pulls: pullsOf(snapshot.links, intent.id).map(({ number, url }) => ({ number, url })),
          minutes: DROP_WINDOW_MS / 60_000,
        })
      }),
  },
  {
    path: ["intent", "use"],
    usage: "intent use <id>",
    summary: "Put an open Intent in use in this work tree",
    flags: {},
    positionals: 1,
    core: true,
    run: coreCommand("intent use"),
  },
  // Before the bare `intent council`, whose path is a prefix of it: the first match runs.
  {
    path: ["intent", "council", "run"],
    usage: INTENT_RUN_USAGE,
    summary:
      "Run a council member in its own harness as an opinion on the Intent named, else the one in use, record the step and print its answer",
    notes: [...COUNCIL_RUN_NOTES, ...INTENT_RUN_NOTES],
    flags: INTENT_RUN_FLAGS,
    positionals: 1,
    optional: true,
    run: (call) => {
      const id = call.args.positionals[0]
      return runIntentMember(call, (snapshot) =>
        id === undefined ? resolveIntent(snapshot) : findIntent(snapshot.project, id),
      )
    },
  },
  {
    path: ["intent", "council"],
    usage: COUNCIL_INTENT_USAGE,
    summary:
      "Record one opine run of a council member that helped set direction on the Intent named, else the one in use",
    input: COUNCIL_STEP_SHAPE,
    notes: [
      ...COUNCIL_STEP_NOTES,
      "an Intent records opine steps only, which help decide direction outside an Assignment; a delegate or review step is recorded on the Assignment it served. Only an open Intent takes one",
      "this is the only way an Intent's council list grows; intent update refuses it",
    ],
    flags: { input: "string" },
    positionals: 1,
    optional: true,
    run: (call) =>
      Effect.gen(function* () {
        const step = yield* call.input(CouncilStep)
        const id = call.args.positionals[0]
        const { intent } = yield* call.update((snapshot) =>
          Effect.gen(function* () {
            const target =
              id === undefined
                ? yield* resolveIntent(snapshot)
                : yield* findIntent(snapshot.project, id)
            return yield* addIntentCouncilStep(snapshot.project, target.id, step)
          }),
        )
        return present({
          id: intent.id,
          state: intent.state,
          council: councilView(intent.council),
        })
      }),
  },
]

/** The `assignment snooze` command: the Assignment half of the end-of-work reminder's snooze. */
export const ASSIGNMENT_SNOOZE_COMMANDS: ReadonlyArray<Command> = [
  {
    path: ["assignment", "snooze"],
    usage: ASSIGNMENT_SNOOZE_USAGE,
    summary:
      "Leave an open Assignment out of the end-of-work reminder for N idle stops, with the user's approval",
    notes: [
      "N is the user's choice, asked at the time; a repeat replaces the snooze. Only a Ready, Running or unaccepted Succeeded Assignment of an open Intent can be snoozed",
      ...REMINDER_NOTES,
    ],
    flags: { stops: "string", "user-answer": "string" },
    positionals: 1,
    run: (call) =>
      Effect.gen(function* () {
        const answer = yield* userAnswer(call.args, ASSIGNMENT_SNOOZE_USAGE)
        const stops = yield* stopsOf(call.args, ASSIGNMENT_SNOOZE_USAGE)
        const at = yield* nowIso
        const id = call.args.positionals[0] ?? ""
        const { assignment } = yield* call.update((snapshot) =>
          snoozeAssignment(snapshot.project, id, { stops, userAnswer: answer }, at),
        )
        return assignmentView(assignment)
      }),
  },
]
