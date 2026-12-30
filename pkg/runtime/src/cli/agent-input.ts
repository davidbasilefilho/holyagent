import { assignment, intent } from "@holyagent/core"
import { Dimension, IMMUTABLE_ASSIGNMENT_FIELDS } from "@holyagent/core/domain/assignment.ts"
import { CouncilStep } from "@holyagent/core/domain/council.ts"
import { AssignmentId, IntentId } from "@holyagent/core/domain/ids.ts"
import { problemsOf } from "@holyagent/core/domain/input.ts"
import { IMMUTABLE_INTENT_FIELDS } from "@holyagent/core/domain/intent.ts"
import { Text } from "@holyagent/core/domain/primitives.ts"
import { Effect, Schema } from "effect"

import { type FlagArgs, type FlagShape, readFlags, scanFlags } from "./args.ts"
import { COUNCIL_FLAG_NOTES, COUNCIL_STEP_FLAGS } from "./council-step.ts"
import { Usage } from "./errors.ts"
import { readOutcome, readRoleTask } from "./synonyms.ts"

/** A typed input or explicit report file supplied alongside the existing command arguments. */
export interface AgentInput {
  readonly argv: ReadonlyArray<string>
  readonly input?: unknown
  readonly reportFile?: string
  /** The flag that named `reportFile`, for the messages about it; `--report-file` when absent. */
  readonly fileFlag?: string
  /** What the adapter read in a different form than given (a synonym); printed with the result. */
  readonly hints?: ReadonlyArray<string>
}

/** Help overrides for commands that carry complex data as flags on the agent surface. */
export interface AgentInputHelp {
  readonly usage: string
  readonly notes: ReadonlyArray<string>
}

const DRAFT_FLAGS =
  "--role-task <role> [--role <name[ for focus]>] --objective <text> [--minutes <n>] --criterion <blocking|advisory:dimension:text>... [--serves <ids>]"
const DRAFT_NOTES = [
  "--role states the role the agent will have, in your own words: `--role 'security reviewer for the setup undo paths'`. It reads as a name, then ` for ` and a focus when there is one. --role-task still routes the work; without --role the role is derived from it.",
  "--minutes <n> says how long the work should take. The brief then says it with the time it is read, and closing prints how long the work took beside it. Without it a dispatch takes the aim from how long the last finished Assignments of the role task took, when there are at least 5, and `aim` says so.",
  "Repeat --criterion for each criterion. Use blocking or advisory, then a dimension and the full criterion text, for example --criterion 'blocking:behavior:Reject malformed input'. Dimensions: behavior, regressions, tests, scope, style, repo-standards.",
  "Optional repeatable flags: --scope, --constraint, --evidence, --ownership-path, --operational-path, --dependency, --independent-from. An operational path is an absolute local path.",
  "Optional single flags: --follow-up-of <assignment-id>, --intent-id <id>, --intent-revision <positive-integer>, --screen.",
  "--serves <c1,c3> names the goal criteria of the Intent this Assignment serves (comma-separated or repeated). An id the Intent does not hold, or any id on an Intent without a goal, is refused. Accepting the Assignment then needs an evidence line for each, by its id or text.",
]

const SHIP_NOTE =
  "--ship <value> sets when the Intent is meant to ship, exactly one of: a release version such as 0.5.1, future (a later release, not chosen yet) or whenever (no priority, when there is time); --clear-ship removes it. It is optional unless the project sets intents.requireShip: then intent create without --ship is refused (ShipRequired), --clear-ship is refused, and status marks open Intents that lack it. It is a plan, not a requirement, so setting or clearing it never moves the revision and --material is not needed. status, intent show and intent list show it, with the earliest release first."

const GOAL_NOTES = [
  "Goal criteria: --criterion '<text>' (repeatable) holds what the user asked for, whole and in your words, and is stored as you give it; --addition '<text>:checkable|guardrail' (repeatable) is yours and must say why. Ids c1, c2... go out in order and are never reused. Two criteria whose text differs only in case, spacing, hyphens, underscores or trailing punctuation are duplicates and are refused.",
  "A criterion is judged as a check unless its text starts with a marker, `[<kind>]`, `[<kind>|<target>]` or `[<kind>|<target>|<stretch>]` where kind is metric, check, rubric or observation, for example --criterion '[metric|p95 -10%|p95 -20%] p95 latency of /search'. The target has to be met; the stretch is what to try for after it. Both are optional, and a stretch needs a target. The marker is not part of the text; text without one is stored verbatim, colons included. The same marker works in --addition's text before its why: '[metric] p95 latency:guardrail'.",
  "--assumption '<text>' (repeatable) records what the goal takes for granted; it is appended and is not material.",
]

const usages: Readonly<Record<string, AgentInputHelp>> = {
  "intent create": {
    usage:
      "intent create --objective <text> [--ship <version|future|whenever>] [--requirement <text>...] [--criterion <text>...] [--addition <text:why>...] [--assumption <text>...]",
    notes: [
      "Repeat --requirement to supply the binding requirements in order.",
      SHIP_NOTE,
      ...GOAL_NOTES,
    ],
  },
  "intent update": {
    usage:
      "intent update [id] [--objective <text>] [--status <text> | <status line flags>] [--ship <version|future|whenever> | --clear-ship] [--requirement <text>...] [--clear-requirements | <requirement item flags>] [--criterion <text>...] [--addition <text:why>...] [--edit-criterion <cN=text>...] [--remove-criterion <cN>...] [--assumption <text>...] [<assumption item flags>] [--material] [--full]",
    notes: [
      "Names the Intent in use unless an id is given. Set at least one flag. --status replaces the Intent's one status (next action, open pull requests, blockers) and is not material. --requirement appends to the recorded list; with --clear-requirements it replaces the list. --material advances the Intent revision and makes older open work stale.",
      "Item flags edit one requirement, assumption or line of the status without resending the rest: --add-requirement <text> (the same as --requirement), --remove-requirement <exact text>, --remove-requirement-at <position>, --replace-requirement <position=new text> (assumptions: --assumption appends, and --remove-assumption, --remove-assumption-at and --replace-assumption work the same; the status: --add-status-line, --remove-status-line, --remove-status-line-at and --replace-status-line, on the lines as `intent show --status` prints them, blank ones counted). Each is repeatable and positions count from 1 in the list as it was before the call. Several in one call apply together or not at all; an item named twice, a position outside the list, a text that matches none or several, or an edit that changes nothing is refused. Item flags with --clear-requirements are ambiguous and refused.",
      "Any change to the goal criteria is material: add with --criterion '<text>' (it always adds) or --addition, edit with --edit-criterion 'c1=<new text>', change only its kind, target or stretch with --edit-criterion 'c1=[metric|p95 -20%]' (text after the marker replaces the text; what an edit does not name stays), remove with --remove-criterion c2, and pass --material (it moves the revision, and clears the baseline when the text or kind of a criterion changes; a new or removed criterion or another target keeps it). Editing or removing a user criterion without --material is refused, and so is an edit that changes nothing. Assumptions are not material.",
      SHIP_NOTE,
      "Never edited, and refused with the reason: --id, --slug, --revision, --state, --close-reason, --created-at, --snooze, --parked, --council, --goal, --baseline.",
      ...GOAL_NOTES,
    ],
  },
  "assignment update": {
    usage:
      "assignment update <id> [--objective <text>] [--role <name[ for focus]>] [--add-<list> <item>...] [--remove-<list> <exact text>...] [--remove-<list>-at <position>...] [--replace-<list> <position=item>...] [--follow-up-of <id> | --clear-follow-up-of] [--screen | --no-screen] [--full]",
    notes: [
      "<list> is scope, constraint, criterion, evidence, ownership-path, operational-path, dependency, independent-from or serves. Each flag is repeatable and edits one item of the list without resending it: add appends, remove names an item by its exact text (--remove-<list>) or its position counted from 1 (--remove-<list>-at), replace puts an item at a position (--replace-criterion '2=blocking:tests:Cover the refusal'). Positions refer to the list as it was before the call. A criterion item is <blocking|advisory>:<dimension>:<text>, an operational path is absolute, and --add-serves and --remove-serves accept comma-separated ids.",
      "Several fields and items go in one call and apply together or not at all; an item named twice, a position outside the list, a text that matches none or several, or an edit that changes nothing is refused. The record keeps the rules of a new one (a writer needs an ownership path or operational path, unique criteria and evidence labels, known served criteria and related Assignments); it cannot depend on itself or on one that depends on it, and it keeps at least one criterion.",
      "Only a Ready Assignment of an open Intent, at its live revision, can be edited: once dispatched it is what its agent was briefed with and what its acceptance is judged against. A Running one is refused (stop it and plan a follow-up with --follow-up-of), and so is one planned against an older revision, which can no longer be dispatched. A finished one takes only other words for what it says, with --objective, --replace-scope and --replace-constraint, for a record that quotes someone or holds something private.",
      "Never edited, and refused with the reason: --id, --role-task, --intent-id, --intent-revision, --slug, --state, --specialist, --result, --acceptance, --snooze, --council, --created-at.",
    ],
  },
  "assignment council": {
    usage: `assignment council <id> ${COUNCIL_STEP_FLAGS}`,
    notes: [
      ...COUNCIL_FLAG_NOTES,
      "any Assignment takes a step, whatever its state, since a member may work around it at any point; this is the only way an Assignment's council list grows, and assignment update refuses --council",
    ],
  },
  "intent council": {
    usage: `intent council [id] ${COUNCIL_STEP_FLAGS}`,
    notes: [
      ...COUNCIL_FLAG_NOTES,
      "an Intent records opine steps only, which help decide direction outside an Assignment; a delegate or review step is recorded on the Assignment it served. Only an open Intent takes one",
      "this is the only way an Intent's council list grows; intent update refuses --council",
    ],
  },
  "intent baseline": {
    usage: "intent baseline [id] --summary <text> --evidence <path-or-label> [--sha <sha>]",
    notes: [
      "Records where the goal criteria stand before the work begins, once per revision. It is refused without goal criteria, and when one exists at the live revision; it stays until the text or kind of a criterion changes, and a new revision allows another, which should also give the start of a criterion added since.",
      "The output says which goals to set now (`next`) and whether every run gets a stretch beside its target (`stretch`, from the setting intents.requireStretch); a stretch that is given is always taken.",
    ],
  },
  "assignment create": {
    usage: `assignment create ${DRAFT_FLAGS} [--id-only]`,
    notes: [
      ...DRAFT_NOTES,
      '--id-only prints the new id alone on one line, so a shell step that only needs it takes it from the same call: `id=$(holyagent-cli assignment create ... --id-only) && holyagent-cli assignment dispatch --id "$id"`.',
    ],
  },
  "assignment dispatch": {
    usage: `assignment dispatch (--id <id>... | --file <path> | ${DRAFT_FLAGS} [--decides <text>]) [--work-tree <path>] [--provider <name>]`,
    notes: [
      "--id starts an existing Ready Assignment and cannot be combined with a draft, except for --work-tree and --provider. Repeat --id to start several in one call.",
      '--file <path> reads a JSON array of dispatch inputs (each `{"id": "<id>"}` or a new draft with the shape of the flags below, as `roleTask`, `objective` and `criteria`, with an optional `decides`, `workTree` and `provider`) and starts them in order in one call: the result has one launch per Assignment, with the same fields a single dispatch prints, and `failed` rows for any that could not start. One --id is a single dispatch; a file always gives the several-form result.',
      "--decides <text> names what the specialist has to judge for itself on a new draft. A new Worker.implementation draft without --decides is created and started as Worker.mechanical (default tier), with `why` saying so; with --decides, it stays Worker.implementation and appends `Left to you to decide: <text>` as the last paragraph of its objective. On any other role, --decides is only appended to the objective. --id keeps the existing Assignment's role.",
      "--work-tree <path> names the work tree the Assignment's work belongs in when it is not the one the command runs in: the brief, the ownership paths and the check for a conflicting Running writer then use it. It is the top folder of a work tree, of this repository or of another that the work needs a change in; the state and the Intent in use still come from the folder the command runs in, and a commit in another repository is made there.",
      "--provider <name> runs the specialist on the provider the user asked for, in a T3 Code thread only, where each specialist is a thread of its own: claude, codex, agy or a name from the `providers` a dispatch prints. Without it dispatch weighs each plan's use against how much of its period has passed (keeping the 20% and 5% floors so work does not hit a limit before reset): small work goes to the plan with the most room for its pace, work that needs judgment to who does it best unless it is more than 10 points ahead of pace and another plan has room, a limit of hours counts before a weekly one, and `why` says which. `providers` has what is left, its pace and when each limit resets; unknown means T3 Code has no recent reading (or no period or reset for pace).",
      ...DRAFT_NOTES,
    ],
  },
  "assignment close": {
    usage:
      "assignment close <id> --outcome <outcome> [--accept <rationale>] (--report-file <path> | --from-agent) [--report-json]",
    notes: [
      "Outcomes: success, failure, errored, interrupted, stopped. Success requires --report-file or --from-agent. --report-json reads a structured report from that file. A word that means an outcome (`accepted`, `done`, `cancelled`) is read as it and the result says so.",
      "--from-agent reads the agent's own final report from its transcript (Claude Code only), so the report is never retyped, or, for a T3 Code thread, from the report that thread saved when it ended (Claude Code and agy); it is the report the agent returned, which --accept then matches against the criteria. An agent of Claude Code that nobody recorded is found by its dispatch prompt and recorded. It refuses when there is no agent, when the transcript is missing or the agent has not returned a final report.",
      "With --accept, supply the specialist's result and the evidence for each blocking criterion and required label. Keep their text intact. --accept cannot carry work from an older revision forward: close without --accept, then run `assignment accept <id> --carry-forward --rationale <text>`.",
    ],
  },
  "assignment accept": {
    usage: "assignment accept <id> --rationale <text> [--report-file <path>] [--carry-forward]",
    notes: [
      "Without --report-file, acceptance uses the stored report. With it, the report and the acceptance of an Assignment accepted already are replaced too, as long as the evidence covers everything.",
      "--carry-forward accepts, at the live revision, work that finished at an earlier one and still holds; the rationale says why.",
      "When a later change touched the files it established, a bounded validation Assignment reassesses it first.",
    ],
  },
}

/** Returns the flag-based help for an agent command, if it differs from the shared help. */
export const agentInputHelp = (path: ReadonlyArray<string>): AgentInputHelp | undefined =>
  Object.hasOwn(usages, path.join(" ")) ? usages[path.join(" ")] : undefined

const one = { kind: "one" } as const
const many = { kind: "many" } as const
const toggle = { kind: "switch" } as const
const value = (args: FlagArgs, name: string) => args.values[name]?.[0]
const invalid = (usage: string, message: string) =>
  new Usage({ message, hint: `Usage: holyagent-cli ${usage}` })
const readAgentFlags = (
  argv: ReadonlyArray<string>,
  flags: Readonly<Record<string, FlagShape>>,
  usage: string,
) => readFlags(argv, flags, usage).pipe(Effect.mapError((error) => invalid(usage, error.message)))

const decode = <S extends Schema.Decoder<unknown>>(schema: S, input: unknown, usage: string) =>
  Schema.decodeUnknownEffect(schema, { onExcessProperty: "error", errors: "all" })(input).pipe(
    Effect.mapError((error) => invalid(usage, problemsOf(error))),
  )

const withoutPositionals = (args: FlagArgs, usage: string) =>
  args.positionals.length === 0
    ? Effect.void
    : Effect.fail(invalid(usage, "Unexpected positional arguments. Pass values with named flags."))

/** `[<kind>|<target>|<stretch>]`, the last two optional, before a text; no marker means a check. */
const CRITERION_MARKER =
  /^\[(metric|check|rubric|observation)(?:\|([^\]|]*)(?:\|([^\]]*))?)?\]\s*([\s\S]*)$/
const ADDITION_WHY = /^([\s\S]*\S)\s*:\s*(checkable|guardrail)\s*$/
const CRITERION_EDIT = /^(c[1-9]\d*)=([\s\S]*)$/

/** A criterion as typed: the marker's kind, target and stretch, and the text after it, verbatim. */
const criterionSpec = (raw: string) => {
  const parts = CRITERION_MARKER.exec(raw)
  if (parts === null) return { text: raw }
  const text = parts[4] ?? ""
  return {
    ...(text.trim() === "" ? {} : { text }),
    kind: parts[1],
    ...(parts[2] === undefined ? {} : { target: parts[2].trim() }),
    ...(parts[3] === undefined ? {} : { stretch: parts[3].trim() }),
  }
}

const additionSpec = (raw: string) => {
  const parts = ADDITION_WHY.exec(raw)
  return parts === null ? criterionSpec(raw) : { ...criterionSpec(parts[1] ?? raw), why: parts[2] }
}

const goalFlags = { criterion: many, addition: many, assumption: many } as const

/**
 * The goal fields of an Intent draft or update that its criterion, addition, edit and removal flags
 * carry. A criterion or addition that is only a marker has no text and is refused.
 */
const goalFields = (args: FlagArgs, usage: string) =>
  Effect.gen(function* () {
    const added = (args.values["criterion"] ?? []).map(criterionSpec)
    const additions = (args.values["addition"] ?? []).map(additionSpec)
    if ([...added, ...additions].some((spec) => spec.text === undefined))
      return yield* invalid(
        usage,
        "A criterion needs its text after the marker, for example --criterion '[metric] p95 latency'",
      )
    const edits: Array<{ id: string } & ReturnType<typeof criterionSpec>> = []
    for (const raw of args.values["edit-criterion"] ?? []) {
      const parts = CRITERION_EDIT.exec(raw)
      const spec = criterionSpec(parts?.[2] ?? "")
      if (parts === null || ((spec.text ?? "").trim() === "" && !("kind" in spec)))
        return yield* invalid(
          usage,
          "--edit-criterion expects cN=<text> or cN=[<kind>|<target>|<stretch>]<text>, for example c1=[metric|p95 -20%]",
        )
      edits.push({ id: parts[1] ?? "", ...spec })
    }
    const removals = args.values["remove-criterion"]
    const assumptions = args.values["assumption"]
    return {
      ...(added.length === 0 ? {} : { criteria: added }),
      ...(additions.length === 0 ? {} : { additions }),
      ...(edits.length === 0 ? {} : { editCriteria: edits }),
      ...(removals === undefined ? {} : { removeCriteria: removals }),
      ...(assumptions === undefined ? {} : { assumptions }),
    }
  })

const POSITION = /^[1-9]\d*$/
const REPLACEMENT = /^([1-9]\d*)=([\s\S]*)$/

/**
 * The flags that edit one list item by item: `add`, `remove` by text, `remove` by position,
 * `replace`.
 */
const itemFlags = (name: string, withAdd = true): Readonly<Record<string, FlagShape>> => ({
  ...(withAdd ? { [`add-${name}`]: many } : {}),
  [`remove-${name}`]: many,
  [`remove-${name}-at`]: many,
  [`replace-${name}`]: many,
})

interface ItemEditOptions {
  /** Reads one item as typed; the text itself when absent. */
  readonly item?: (raw: string) => Effect.Effect<unknown, Usage>
  /** Whether a value may hold several comma-separated items. */
  readonly commas?: boolean
}

/**
 * The edits of one list that its item flags carry, as the `{add, remove, replace}` of the typed
 * input: a text names an item to remove by its exact text, `--remove-<name>-at` by its position,
 * and `--replace-<name> <position>=<item>` replaces the item there. Undefined when none was given.
 */
const itemEdit = (args: FlagArgs, usage: string, name: string, options: ItemEditOptions = {}) =>
  Effect.gen(function* () {
    const read = options.item ?? ((raw: string) => Effect.succeed(raw))
    const given = (flag: string) =>
      (args.values[flag] ?? []).flatMap((raw) =>
        options.commas === true ? raw.split(",").map((part) => part.trim()) : [raw],
      )
    const added = yield* Effect.forEach(given(`add-${name}`), read)
    const byPosition = args.values[`remove-${name}-at`] ?? []
    if (byPosition.some((position) => !POSITION.test(position)))
      return yield* invalid(
        usage,
        `--remove-${name}-at expects a position counted from 1, such as 2`,
      )
    const replaced: Array<{ at: number; with: unknown }> = []
    for (const raw of args.values[`replace-${name}`] ?? []) {
      const parts = REPLACEMENT.exec(raw)
      if (parts === null)
        return yield* invalid(
          usage,
          `--replace-${name} expects <position>=<new item>, such as 2=new text`,
        )
      replaced.push({ at: Number(parts[1]), with: yield* read(parts[2] ?? "") })
    }
    const removed = [...given(`remove-${name}`), ...byPosition.map(Number)]
    return added.length + removed.length + replaced.length === 0
      ? undefined
      : {
          ...(added.length === 0 ? {} : { add: added }),
          ...(removed.length === 0 ? {} : { remove: removed }),
          ...(replaced.length === 0 ? {} : { replace: replaced }),
        }
  })

/** `closeReason` as `--close-reason`. */
const flagOf = (field: string) => field.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)

const ID_REASON =
  "the id names the record to edit and never changes; give it as the first argument to choose which"

/**
 * The flags of fields that never change, accepted only to be refused with their reason (the id's
 * included), so an attempt is told why instead of that the flag is unknown.
 */
const fixedFlags = (reasons: Readonly<Record<string, string>>) => ({
  ...Object.fromEntries(Object.keys(reasons).map((field) => [flagOf(field), one])),
  id: one,
})

/** Refuses the first fixed field the command line tried to set, with its reason. */
const refuseFixed = (args: FlagArgs, usage: string, reasons: Readonly<Record<string, string>>) => {
  const reason = (flag: string) => (flag === "id" ? ID_REASON : reasons[flag])
  const fields = ["id", ...Object.keys(reasons)]
  const tried = fields.find((field) => args.values[flagOf(field)] !== undefined)
  return tried === undefined
    ? Effect.void
    : Effect.fail(invalid(usage, `--${flagOf(tried)} cannot be edited: ${reason(tried)}`))
}

const optionalIntentId = (args: FlagArgs, usage: string) =>
  Effect.gen(function* () {
    const [id, ...extra] = args.positionals
    if (extra.length > 0)
      return yield* invalid(usage, "Unexpected positional arguments. Give at most one Intent id.")
    return id === undefined ? undefined : yield* decode(IntentId, id, usage)
  })

const baselineInput = (argv: ReadonlyArray<string>, usage: string) =>
  Effect.gen(function* () {
    const args = yield* readAgentFlags(argv, { summary: one, evidence: one, sha: one }, usage)
    const id = yield* optionalIntentId(args, usage)
    const summary = value(args, "summary")
    const evidence = value(args, "evidence")
    if (summary === undefined) return yield* invalid(usage, "Missing --summary")
    if (evidence === undefined) return yield* invalid(usage, "Missing --evidence")
    const sha = value(args, "sha")
    const fields = { summary, evidence, ...(sha === undefined ? {} : { sha }) }
    yield* decode(intent.schemas.baseline, fields, usage)
    return { argv: id === undefined ? [] : [id], input: fields }
  })

const intentInput = (command: string, argv: ReadonlyArray<string>, usage: string) =>
  Effect.gen(function* () {
    const create = command === "intent create"
    const args = yield* readAgentFlags(
      argv,
      {
        objective: one,
        requirement: many,
        ship: one,
        ...goalFlags,
        ...(create
          ? {}
          : {
              status: one,
              "clear-ship": toggle,
              material: toggle,
              "person-insists": toggle,
              full: toggle,
              "clear-requirements": toggle,
              "edit-criterion": many,
              "remove-criterion": many,
              ...itemFlags("status-line"),
              ...itemFlags("requirement"),
              ...itemFlags("assumption", false),
              ...fixedFlags(IMMUTABLE_INTENT_FIELDS),
            }),
      },
      usage,
    )
    if (create) yield* withoutPositionals(args, usage)
    else yield* refuseFixed(args, usage, IMMUTABLE_INTENT_FIELDS)
    const id = create ? undefined : yield* optionalIntentId(args, usage)
    const objective = value(args, "objective")
    const status = value(args, "status")
    const statusEdit = create ? undefined : yield* itemEdit(args, usage, "status-line")
    const ship = value(args, "ship")
    const clearShip = args.switches.has("clear-ship")
    const requested = args.values["requirement"]
    const clear = args.switches.has("clear-requirements")
    const material = args.switches.has("material")
    if (create && objective === undefined) return yield* invalid(usage, "Missing --objective")
    if (ship !== undefined && clearShip)
      return yield* invalid(usage, "Use either --ship or --clear-ship")
    const edited = create ? undefined : yield* itemEdit(args, usage, "requirement")
    // On an update --requirement appends, as --assumption and --criterion do: the list holds what
    // the user asked for, so only --clear-requirements may drop what is recorded.
    const requirements = create ? requested : clear ? (requested ?? []) : undefined
    const requirementEdit =
      create || clear || requested === undefined
        ? edited
        : { ...edited, add: [...requested, ...(edited?.add ?? [])] }
    const assumptionEdit = create ? undefined : yield* itemEdit(args, usage, "assumption")
    if (requirementEdit !== undefined && requirements !== undefined)
      return yield* invalid(
        usage,
        "--clear-requirements drops the whole list, so it cannot be combined with --add-requirement, --remove-requirement, --remove-requirement-at or --replace-requirement: give one or the other, or give the new list with --requirement",
      )
    const goal = yield* goalFields(args, usage)
    if (
      objective === undefined &&
      status === undefined &&
      statusEdit === undefined &&
      ship === undefined &&
      !clearShip &&
      requirements === undefined &&
      requirementEdit === undefined &&
      assumptionEdit === undefined &&
      !material &&
      Object.keys(goal).length === 0
    )
      return yield* invalid(
        usage,
        "Supply --objective, --status, --add-status-line, --remove-status-line, --remove-status-line-at, --replace-status-line, --ship, --clear-ship, --requirement, --clear-requirements, --add-requirement, --remove-requirement, --remove-requirement-at, --replace-requirement, --criterion, --addition, --edit-criterion, --remove-criterion, --assumption, --remove-assumption, --remove-assumption-at, --replace-assumption, or --material",
      )
    const fields = {
      ...(objective === undefined ? {} : { objective }),
      ...(status === undefined ? {} : { status }),
      ...(statusEdit === undefined ? {} : { editStatus: statusEdit }),
      ...(ship === undefined ? (clearShip ? { ship: null } : {}) : { ship }),
      ...(requirements === undefined ? {} : { requirements }),
      ...(requirementEdit === undefined ? {} : { editRequirements: requirementEdit }),
      ...(assumptionEdit === undefined ? {} : { editAssumptions: assumptionEdit }),
      ...goal,
    }
    if (create) return { argv: [], input: yield* decode(intent.schemas.create, fields, usage) }
    yield* decode(intent.schemas.update, { ...fields, material }, usage)
    return {
      argv: [
        ...(id === undefined ? [] : [id]),
        ...(material ? ["--material"] : []),
        ...(args.switches.has("person-insists") ? ["--person-insists"] : []),
        ...(args.switches.has("full") ? ["--full"] : []),
      ],
      input: fields,
    }
  })

const draftFlags = {
  "role-task": one,
  role: one,
  objective: one,
  minutes: one,
  scope: many,
  constraint: many,
  criterion: many,
  evidence: many,
  "ownership-path": many,
  "operational-path": many,
  dependency: many,
  "independent-from": many,
  "follow-up-of": one,
  serves: many,
  screen: toggle,
  "intent-id": one,
  "intent-revision": one,
}

const CRITERION_SHAPE = `<blocking|advisory>:<dimension>:<text>, for example "blocking:behavior:Reject malformed input" (dimensions: ${Dimension.literals.join(", ")})`

/** A `--criterion` value as the fields of a criterion, or undefined when it lacks one of the parts. */
const criterionOf = (raw: string) => {
  const parts = /^(blocking|advisory):([^:]+):([\s\S]+)$/i.exec(raw)
  return parts === null
    ? undefined
    : { blocking: parts[1]?.toLowerCase() === "blocking", dimension: parts[2], text: parts[3] }
}

/** Stands in for a missing required value, so that the rest of the draft is still checked. */
const STAND_IN = {
  roleTask: "Worker.implementation",
  objective: "missing",
  criterion: { blocking: true, dimension: "behavior", text: "missing" },
}

const assignmentInput = (command: string, argv: ReadonlyArray<string>, usage: string) =>
  Effect.gen(function* () {
    const dispatching = command === "assignment dispatch"
    const { problems: misread, ...args } = scanFlags(argv, {
      ...draftFlags,
      ...(dispatching
        ? { id: many, file: one, "work-tree": one, provider: one, decides: one }
        : { "id-only": toggle }),
    })
    // Every problem of a draft is told in one refusal, so it takes one correction and not one each.
    const problems = [
      ...misread,
      ...(args.positionals.length === 0
        ? []
        : ["Unexpected positional arguments. Pass values with named flags."]),
    ]
    const ids = args.values["id"]
    const file = value(args, "file")
    const workTree = value(args, "work-tree")
    const provider = value(args, "provider")
    const placed = (input: object) => ({
      ...input,
      ...(workTree === undefined ? {} : { workTree }),
      ...(provider === undefined ? {} : { provider }),
    })
    if (ids !== undefined || file !== undefined) {
      if (problems.length > 0) return yield* invalid(usage, problems.join("; "))
      const named = file === undefined ? "id" : "file"
      const others = Object.keys(args.values).filter(
        (name) =>
          name !== "work-tree" && name !== named && (name !== "provider" || file !== undefined),
      )
      if (
        others.length > 0 ||
        args.switches.size !== 0 ||
        (ids !== undefined && file !== undefined)
      )
        return yield* invalid(
          usage,
          "Use --id (repeatable, with --work-tree or --provider if needed) or --file on its own (with --work-tree; a provider goes in the file's items) to dispatch existing Assignments",
        )
      if (file !== undefined) {
        if (file.trim() === "" || file === "-" || file.includes("\0"))
          return yield* invalid(usage, "--file expects a local file path")
        // The file is read by the engine, which hands it to the command as its JSON input; the
        // work tree goes by flag because the file's items are each their own input.
        return {
          argv: workTree === undefined ? [] : [`--work-tree=${workTree}`],
          reportFile: file,
          fileFlag: "--file",
        }
      }
      const found = yield* Effect.forEach(ids ?? [], (given) =>
        decode(AssignmentId, given, usage).pipe(Effect.map((id) => placed({ id }))),
      )
      // One id stays the single dispatch it always was; several are one call that dispatches all.
      return { argv: [], input: found.length === 1 ? found[0] : found }
    }
    const roleTask = value(args, "role-task")
    const objective = value(args, "objective")
    const role = value(args, "role")
    const decides = dispatching ? value(args, "decides") : undefined
    const givenCriteria = args.values["criterion"]
    if (roleTask === undefined) problems.push("Missing --role-task")
    if (objective === undefined) problems.push("Missing --objective")
    if (givenCriteria === undefined) problems.push(`Missing --criterion ${CRITERION_SHAPE}`)
    const criteria = (givenCriteria ?? []).map((given) => {
      const criterion = criterionOf(given)
      if (criterion === undefined)
        problems.push(`--criterion "${given}" expects ${CRITERION_SHAPE}`)
      return criterion ?? STAND_IN.criterion
    })
    const operationalPaths = args.values["operational-path"]
    const followUpOf = value(args, "follow-up-of")
    const intentId = value(args, "intent-id")
    const revision = value(args, "intent-revision")
    if (
      revision !== undefined &&
      (!/^[1-9]\d*$/.test(revision) || !Number.isSafeInteger(Number(revision)))
    )
      problems.push("--intent-revision expects a positive safe integer")
    const minutes = value(args, "minutes")
    if (minutes !== undefined && !/^[1-9]\d{0,5}$/.test(minutes))
      problems.push("--minutes expects a positive whole number")
    const list = (flag: string) => args.values[flag] ?? []
    const serves = (args.values["serves"] ?? []).flatMap((given) =>
      given.split(",").map((part) => part.trim()),
    )
    if (serves.some((part) => part === ""))
      problems.push("--serves expects criterion ids such as c1,c3")
    const draft = {
      roleTask: roleTask ?? STAND_IN.roleTask,
      ...(role === undefined ? {} : { role }),
      objective: objective ?? STAND_IN.objective,
      criteria: givenCriteria === undefined ? [STAND_IN.criterion] : criteria,
      ...(minutes === undefined ? {} : { minutes: Number(minutes) }),
      scope: list("scope"),
      constraints: list("constraint"),
      evidence: list("evidence"),
      ownershipPaths: list("ownership-path"),
      dependencies: list("dependency"),
      independentFrom: list("independent-from"),
      ...(operationalPaths === undefined
        ? {}
        : {
            operationalResources: operationalPaths.map((target) => ({
              kind: "local-path",
              target,
            })),
          }),
      ...(followUpOf === undefined ? {} : { followUpOf }),
      ...(args.values["serves"] === undefined ? {} : { serves }),
      ...(intentId === undefined ? {} : { intentId }),
      ...(revision === undefined ? {} : { intentRevision: Number(revision) }),
      ...(args.switches.has("screen") ? { screen: true } : {}),
      ...(decides === undefined ? {} : { decides }),
    }
    const input = yield* decode(
      dispatching ? assignment.schemas.dispatch.members[1] : assignment.schemas.create,
      draft,
      usage,
    ).pipe(Effect.mapError((error) => invalid(usage, [...problems, error.message].join("; "))))
    if (problems.length > 0) return yield* invalid(usage, problems.join("; "))
    const hint = roleTask === undefined ? undefined : readRoleTask(roleTask)?.hint
    return {
      argv: args.switches.has("id-only") ? ["--id-only"] : [],
      input: placed(input),
      ...(hint === undefined ? {} : { hints: [hint] }),
    }
  })

/** The lists of an Assignment edit: the flag word, the field it edits and how a value reads. */
const EDIT_LISTS: ReadonlyArray<{
  readonly flag: string
  readonly field: string
  readonly options?: ItemEditOptions
}> = [
  { flag: "scope", field: "scope" },
  { flag: "constraint", field: "constraints" },
  { flag: "criterion", field: "criteria", options: { item: (raw) => decodeCriterionFlag(raw) } },
  { flag: "evidence", field: "evidence" },
  { flag: "ownership-path", field: "ownershipPaths" },
  {
    flag: "operational-path",
    field: "operationalResources",
    options: { item: (target) => Effect.succeed({ kind: "local-path", target }) },
  },
  { flag: "dependency", field: "dependencies" },
  { flag: "independent-from", field: "independentFrom" },
  { flag: "serves", field: "serves", options: { commas: true } },
]

const decodeCriterionFlag = (raw: string) => {
  const criterion = criterionOf(raw)
  return criterion === undefined
    ? Effect.fail(invalid("assignment update", `a criterion item expects ${CRITERION_SHAPE}`))
    : Effect.succeed(criterion)
}

const assignmentUpdateInput = (argv: ReadonlyArray<string>, usage: string) =>
  Effect.gen(function* () {
    const args = yield* readAgentFlags(
      argv,
      {
        objective: one,
        role: one,
        "follow-up-of": one,
        "clear-follow-up-of": toggle,
        screen: toggle,
        "no-screen": toggle,
        full: toggle,
        ...Object.assign({}, ...EDIT_LISTS.map(({ flag }) => itemFlags(flag))),
        ...fixedFlags(IMMUTABLE_ASSIGNMENT_FIELDS),
      },
      usage,
    )
    yield* refuseFixed(args, usage, IMMUTABLE_ASSIGNMENT_FIELDS)
    const [rawId, ...extra] = args.positionals
    if (rawId === undefined || extra.length > 0)
      return yield* invalid(usage, "Supply exactly one Assignment id")
    const id = yield* decode(AssignmentId, rawId, usage)
    const followUp = value(args, "follow-up-of")
    if (followUp !== undefined && args.switches.has("clear-follow-up-of"))
      return yield* invalid(usage, "Use either --follow-up-of or --clear-follow-up-of")
    if (args.switches.has("screen") && args.switches.has("no-screen"))
      return yield* invalid(usage, "Use either --screen or --no-screen")
    const objective = value(args, "objective")
    const role = value(args, "role")
    const lists: Record<string, unknown> = {}
    for (const { flag, field, options } of EDIT_LISTS) {
      const edit = yield* itemEdit(args, usage, flag, options)
      if (edit !== undefined) lists[field] = edit
    }
    const fields = {
      ...(objective === undefined ? {} : { objective }),
      ...(role === undefined ? {} : { role }),
      ...lists,
      ...(followUp === undefined ? {} : { followUpOf: followUp }),
      ...(args.switches.has("clear-follow-up-of") ? { followUpOf: null } : {}),
      ...(args.switches.has("screen") ? { screen: true } : {}),
      ...(args.switches.has("no-screen") ? { screen: false } : {}),
    }
    if (Object.keys(fields).length === 0)
      return yield* invalid(
        usage,
        "Supply at least one field to change: --objective, --role, --add-<list>, --remove-<list>, --remove-<list>-at, --replace-<list>, --follow-up-of, --clear-follow-up-of, --screen or --no-screen",
      )
    yield* decode(assignment.schemas.update, { ...fields, id }, usage)
    return { argv: [id, ...(args.switches.has("full") ? ["--full"] : [])], input: fields }
  })

const reportInput = (command: string, argv: ReadonlyArray<string>, usage: string) =>
  Effect.gen(function* () {
    const close = command === "assignment close"
    const args = yield* readAgentFlags(
      argv,
      close
        ? {
            outcome: one,
            accept: one,
            "report-file": one,
            "report-json": toggle,
            "from-agent": toggle,
          }
        : { rationale: one, "report-file": one, "carry-forward": toggle },
      usage,
    )
    const [rawId] = args.positionals
    if (args.positionals.length !== 1)
      return yield* invalid(usage, "Supply exactly one Assignment id")
    const id = yield* decode(AssignmentId, rawId, usage)
    const file = value(args, "report-file")
    if (file !== undefined && (file.trim() === "" || file === "-" || file.includes("\0")))
      return yield* invalid(usage, "--report-file expects a local file path")
    if (close) {
      const outcomeArg = value(args, "outcome")
      if (outcomeArg === undefined) return yield* invalid(usage, "Missing --outcome")
      const read = readOutcome(outcomeArg)
      const outcome = yield* decode(
        assignment.schemas.close.fields.outcome,
        read?.value ?? outcomeArg,
        usage,
      )
      const json = args.switches.has("report-json")
      const fromAgent = args.switches.has("from-agent")
      if (fromAgent && (file !== undefined || json))
        return yield* invalid(
          usage,
          "--from-agent reads the report from the agent itself: give it without --report-file or --report-json",
        )
      if (file === undefined && !fromAgent && (outcome === "success" || json))
        return yield* invalid(
          usage,
          "Supply --report-file or --from-agent for a successful result, or --report-json",
        )
      const acceptance = value(args, "accept")
      if (acceptance !== undefined) yield* decode(Text, acceptance, usage)
      return {
        argv: [
          id,
          `--outcome=${outcome}`,
          ...(acceptance === undefined ? [] : [`--accept=${acceptance}`]),
          ...(json ? ["--report-json"] : []),
          ...(fromAgent ? ["--from-agent"] : []),
        ],
        ...(file === undefined ? {} : { reportFile: file }),
        ...(read?.hint === undefined ? {} : { hints: [read.hint] }),
      }
    }
    const rationaleArg = value(args, "rationale")
    if (rationaleArg === undefined) return yield* invalid(usage, "Missing --rationale")
    const rationale = yield* decode(Text, rationaleArg, usage)
    return {
      argv: [
        id,
        `--rationale=${rationale}`,
        ...(args.switches.has("carry-forward") ? ["--carry-forward"] : []),
        ...(file === undefined ? [] : ["--report"]),
      ],
      ...(file === undefined ? {} : { reportFile: file }),
    }
  })

const COUNCIL_FLAG_SHAPE = {
  member: one,
  role: one,
  provider: one,
  model: one,
  effort: one,
  profile: one,
  "started-at": one,
  "finished-at": one,
  outcome: one,
  result: one,
} as const

/** The council step that `assignment council` and `intent council` take, from their flags. */
const councilInput = (command: string, argv: ReadonlyArray<string>, usage: string) =>
  Effect.gen(function* () {
    const args = yield* readAgentFlags(argv, COUNCIL_FLAG_SHAPE, usage)
    const [id, ...extra] = args.positionals
    if (extra.length > 0 || (command === "assignment council" && id === undefined))
      return yield* invalid(
        usage,
        command === "assignment council"
          ? "Supply exactly one Assignment id"
          : "Unexpected positional arguments. Give at most one Intent id.",
      )
    const required = (flag: string) => {
      const given = value(args, flag)
      return given === undefined ? invalid(usage, `Missing --${flag}`) : Effect.succeed(given)
    }
    const member = yield* required("member")
    const finishedAt = value(args, "finished-at")
    const step = {
      member,
      role: yield* required("role"),
      launch: {
        host: member,
        provider: yield* required("provider"),
        model: yield* required("model"),
        effort: yield* required("effort"),
        profile: value(args, "profile") ?? "normal",
      },
      startedAt: yield* required("started-at"),
      ...(finishedAt === undefined ? {} : { finishedAt }),
      outcome: yield* required("outcome"),
      result: yield* required("result"),
    }
    return { argv: id === undefined ? [] : [id], input: yield* decode(CouncilStep, step, usage) }
  })

/** Converts the machine CLI's typed flags to existing operation inputs without touching stdin. */
export const adaptAgentInput = (
  path: ReadonlyArray<string>,
  argv: ReadonlyArray<string>,
): Effect.Effect<AgentInput, Usage> => {
  const command = path.join(" ")
  const help = agentInputHelp(path)
  if (help === undefined) return Effect.succeed({ argv })
  if (command === "intent baseline") return baselineInput(argv, help.usage)
  if (command === "assignment council" || command === "intent council")
    return councilInput(command, argv, help.usage)
  if (path[0] === "intent") return intentInput(command, argv, help.usage)
  if (command === "assignment update") return assignmentUpdateInput(argv, help.usage)
  if (path[1] === "create" || path[1] === "dispatch")
    return assignmentInput(command, argv, help.usage)
  return reportInput(command, argv, help.usage)
}
