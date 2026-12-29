import { resolveIntent } from "@holyagent/core/api/context.ts"
import {
  addIntentCouncilStep,
  CouncilStep,
  withNeutralResult,
} from "@holyagent/core/domain/council.ts"
import { findIntent } from "@holyagent/core/domain/project.ts"
import {
  MAX_SNOOZE_STOPS,
  parkIntent,
  resumeIntent,
  snoozeAssignment,
  snoozeIntent,
} from "@holyagent/core/domain/reminder.ts"
import { Clock, Effect } from "effect"

import { type Parsed, requiredFlag, userAnswerFlag } from "./args.ts"
import { coreCommand, USAGES } from "./core.ts"
import {
  COUNCIL_RUN_NOTES,
  INTENT_RUN_FLAGS,
  INTENT_RUN_NOTES,
  INTENT_RUN_USAGE,
  runIntentMember,
} from "./council-run.ts"
import { COUNCIL_STEP_NOTES, COUNCIL_STEP_SHAPE } from "./council-step.ts"
import { Usage } from "./errors.ts"
import type { Command } from "./types.ts"
import { assignmentView, councilView, intentView, present } from "./views.ts"

const SHIP_VALUES = "<version>|future|whenever"

const nowIso = Clock.currentTimeMillis.pipe(Effect.map((ms) => new Date(ms).toISOString()))

const SNOOZE_USAGE = "intent snooze [id] --stops <n> --user-answer <what the user answered>"
const COUNCIL_INTENT_USAGE = "intent council [id] [--input <json>]"
const ASSIGNMENT_SNOOZE_USAGE =
  "assignment snooze <id> --stops <n> --user-answer <what the user answered>"
const PARK_USAGE = "intent park [id] --reason <text> --user-answer <what the user answered>"

/**
 * What the user answered to approve a snooze or a park. The command refuses without it, so the root
 * cannot silence the reminder on its own: it has to ask the user and say what they answered. The
 * record travels with the state, so the answer is told and not quoted.
 */
const userAnswer = (args: Parsed, usage: string) => {
  const answer = userAnswerFlag(args)
  return answer === undefined
    ? Effect.fail(
        new Usage({
          message: "Missing --user-answer: the reminder is silenced only with the user's approval",
          hint: `Ask the user with your question tool, then pass what they answered, told in your words and not quoted, since the record travels with the state. Usage: holyagent-cli ${usage}`,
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
  "the end-of-work reminder lists the running Assignments this session dispatched or used, when nothing runs. An Intent snooze has no effect on it today: use `assignment snooze`, or `intent park` for a whole Intent. Both are for items the user chooses to leave open, and need their answer in --user-answer",
]

const SHIP_NOTE =
  "ship is when the Intent is meant to ship, exactly one of: a release version such as 0.5.1, future (a later release, not chosen yet) or whenever (no priority, when there is time). It is optional unless the project sets intents.requireShip, in which case intent create without it is refused (ShipRequired) and status marks open Intents that lack it. It is a plan, not a requirement: setting or clearing it (ship: null in the input of intent update) never moves the revision. status, intent show and intent list show it, with the earliest release first"

const GOAL_DRAFT_SHAPE =
  "criteria?: [{text, kind?: metric|check|rubric|observation, target?, stretch?}], additions?: [{text, why: checkable|guardrail, kind?, target?, stretch?}], assumptions?: [text]"

const ITEM_EDIT =
  "{add?: [text], remove?: [position|exactText], replace?: [{at: position, with: text}]}"

const GOAL_NOTES: ReadonlyArray<string> = [
  "goal: criteria are the user's own, additions are yours and need a why; ids c1, c2... go out in order and are never reused; kind defaults to check; target has to be met, and stretch is what to try for after it (it needs a target). Assignments name the criteria they serve with serves: [id], and acceptance needs support for each",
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
    usage: "intent show [id] [--status]",
    summary: "Show an Intent: the one named, else the one in use",
    notes: [
      "--status prints only the status with real line breaks, without the rest of the Intent, and says on stderr when it was written; without the flag that is `statusAt`",
      "`spend` sums what its agents used, as measured when their Assignments closed: tokens, calls and the API-equivalent cost (list prices, not a bill)",
    ],
    flags: { status: "boolean" },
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
    input: `{objective?, status?: text, editStatus?: ${ITEM_EDIT}, ship?: ${SHIP_VALUES}|null, requirements?: [text], editRequirements?: ${ITEM_EDIT}, ${GOAL_DRAFT_SHAPE}, editAssumptions?: ${ITEM_EDIT}, editCriteria?: [{id, text?, kind?, target?, stretch?}], removeCriteria?: [id]}`,
    notes: [
      "status replaces the Intent's one status (next action, open pull requests, blockers) as a whole and is not material; replace it at each transition instead of logging; editStatus edits single lines of it, as `intent show --status` prints them, blank ones counted",
      "--material when requirements, user-visible behavior, architecture, security, contracts, dependencies or deployment change; omit it for clarifications. Open work planned on the old revision is then stale",
      "any change to the goal criteria (add, edit, remove) is material: it needs --material, moves the revision, and clears the baseline when the text or kind of a criterion changes; editing or removing a user criterion is refused without it. assumptions are not material",
      "requirements replaces the whole list; editRequirements, editAssumptions and editStatus edit single items without resending it: add appends in order, remove takes a position counted from 1 (a number) or an item's exact text (a string), replace puts a text at a position. Positions refer to the list as it was before the call, several edits go in one call and apply together or not at all, and one that names an item twice, a position outside the list, a text that matches none or several, or changes nothing is refused. requirements with editRequirements is refused as ambiguous",
      "never edited, and refused with the reason: slug, revision (moves with --material and a reopen), state (intent close and reopen), closeReason, createdAt, snooze, parked, council (intent council), goal and baseline (intent baseline)",
      "prints the id, revision, state, the fields edited and the size of each list; --full prints the whole record, as intent show does",
      SHIP_NOTE,
      ...GOAL_NOTES,
    ],
    flags: {
      input: "string",
      material: "boolean",
      "person-insists": "boolean",
      full: "boolean",
    },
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
      "refused without goal criteria, and when a baseline is already recorded at the live revision; it stays until the text or kind of a criterion changes, and a new revision allows another, which should also give the start of a criterion added since",
      "the output says which goals to set now (next) and whether every run gets a stretch beside its target (stretch: on or off, from the setting intents.requireStretch); a stretch that is given is always taken",
    ],
    flags: { input: "string" },
    positionals: 1,
    optional: true,
    core: true,
    run: coreCommand("intent baseline"),
  },
  {
    path: ["intent", "close"],
    usage: USAGES.intentClose,
    summary: "Close the Intent in use; --cancel cancels its Ready and Running Assignments",
    notes: ["pull before closing: another clone may hold work this one cannot see"],
    flags: { reason: "string", cancel: "string" },
    renamedFlags: { drop: "--cancel <reason>" },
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
        const { intent } = yield* call.update((snapshot, reports) =>
          Effect.gen(function* () {
            const target =
              id === undefined
                ? yield* resolveIntent(snapshot)
                : yield* findIntent(snapshot.project, id)
            return yield* addIntentCouncilStep(
              snapshot.project,
              target.id,
              withNeutralResult(step, reports),
            )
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
