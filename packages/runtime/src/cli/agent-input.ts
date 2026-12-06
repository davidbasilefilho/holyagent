import { assignment, intent } from "@holyagent/core"
import { Effect, Schema } from "effect"

import { Criterion } from "../domain/assignment.ts"
import { AssignmentId, IntentId } from "../domain/ids.ts"
import { Text } from "../domain/primitives.ts"
import { type FlagArgs, type FlagShape, readFlags } from "./args.ts"
import { Usage } from "./errors.ts"

/** A typed input or explicit report file supplied alongside the existing command arguments. */
export interface AgentInput {
  readonly argv: ReadonlyArray<string>
  readonly input?: unknown
  readonly reportFile?: string
}

/** Help overrides for commands that carry complex data as flags on the agent surface. */
export interface AgentInputHelp {
  readonly usage: string
  readonly notes: ReadonlyArray<string>
}

const DRAFT_FLAGS =
  "--role-task <role> --objective <text> --criterion <blocking|advisory:dimension:text>..."
const DRAFT_NOTES = [
  "Repeat --criterion for each criterion. Use blocking or advisory, then a dimension and the full criterion text, for example --criterion 'blocking:behavior:Reject malformed input'. Dimensions: behavior, regressions, tests, scope, style, repo-standards.",
  "Optional repeatable flags: --scope, --constraint, --evidence, --ownership-path, --operational-path, --dependency, --independent-from. An operational path is an absolute local path.",
  "Optional single flags: --follow-up-of <assignment-id>, --intent-id <id>, --intent-revision <positive-integer>, --screen.",
  "--serves <c1,c3> names the goal criteria of the Intent this Assignment serves (comma-separated or repeated). An id the Intent does not hold, or any id on an Intent without a goal, is refused. Accepting the Assignment then needs an evidence line for each, by its id or text.",
]

const GOAL_NOTES = [
  "Goal criteria: --criterion '<text>' (repeatable) is the user's own; --addition '<text>:checkable|guardrail' (repeatable) is yours and must say why. Ids c1, c2... go out in order and are never reused.",
  "A criterion is judged as a check unless its text starts with `<kind>:` or `<kind>(<threshold>):` where kind is metric, check, rubric or observation, for example --criterion 'metric(p95 -10%): p95 latency of /search'. The same prefix works after --addition's text before its why: 'metric(p95 -10%): p95 latency:guardrail'.",
  "--assumption '<text>' (repeatable) records what the goal takes for granted; it is appended and is not material.",
]

const usages: Readonly<Record<string, AgentInputHelp>> = {
  "intent create": {
    usage:
      "intent create --objective <text> [--requirement <text>...] [--criterion <text>...] [--addition <text:why>...] [--assumption <text>...]",
    notes: ["Repeat --requirement to supply the binding requirements in order.", ...GOAL_NOTES],
  },
  "intent update": {
    usage:
      "intent update [id] [--objective <text>] [--requirement <text>... | --clear-requirements] [--criterion <text | cN=text>...] [--addition <text:why>...] [--remove-criterion <cN>...] [--assumption <text>...] [--material]",
    notes: [
      "Names the Intent in use unless an id is given. Set at least one flag. Requirements replace the previous list. --material advances the Intent revision and makes older open work stale.",
      "Any change to the goal criteria is material: add with --criterion '<text>' or --addition, edit with --criterion c1='<new text>', remove with --remove-criterion c2, and always pass --material (it moves the revision and clears the baseline). Editing or removing a user criterion without --material is refused.",
      ...GOAL_NOTES,
    ],
  },
  "intent baseline": {
    usage: "intent baseline [id] --summary <text> --evidence <path-or-label> [--sha <sha>]",
    notes: [
      "Records where the goal criteria stand before the work begins, once per revision. It is refused without goal criteria, and when one exists at the live revision; a material change clears it.",
    ],
  },
  "assignment create": { usage: `assignment create ${DRAFT_FLAGS}`, notes: DRAFT_NOTES },
  "assignment dispatch": {
    usage: `assignment dispatch (--id <id> | ${DRAFT_FLAGS})`,
    notes: [
      "--id starts an existing Ready Assignment and cannot be combined with a draft.",
      ...DRAFT_NOTES,
    ],
  },
  "assignment close": {
    usage:
      "assignment close <id> --outcome <outcome> [--accept <rationale>] [--report-file <path>] [--report-json]",
    notes: [
      "Outcomes: success, failure, errored, interrupted, stopped. Success requires --report-file. --report-json reads a structured report from that file.",
      "With --accept, supply the specialist's result and the evidence for each blocking criterion and required label. Keep their text intact.",
    ],
  },
  "assignment accept": {
    usage: "assignment accept <id> --rationale <text> [--report-file <path>] [--carry-forward]",
    notes: ["Without --report-file, acceptance uses the stored report."],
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
  Schema.decodeUnknownEffect(schema, { onExcessProperty: "error" })(input).pipe(
    Effect.mapError((error) => invalid(usage, error.message)),
  )

const withoutPositionals = (args: FlagArgs, usage: string) =>
  args.positionals.length === 0
    ? Effect.void
    : Effect.fail(invalid(usage, "Unexpected positional arguments. Pass values with named flags."))

/** `<kind>:` or `<kind>(<threshold>):` before a criterion's text; no prefix means a check. */
const CRITERION_SPEC = /^(metric|check|rubric|observation)(?:\((.*?)\))?:\s*(\S[\s\S]*)$/
const ADDITION_WHY = /^([\s\S]*\S)\s*:\s*(checkable|guardrail)\s*$/
const CRITERION_EDIT = /^(c[1-9]\d*)=([\s\S]*)$/

const criterionSpec = (raw: string) => {
  const parts = CRITERION_SPEC.exec(raw)
  return parts === null
    ? { text: raw }
    : {
        text: parts[3] ?? raw,
        kind: parts[1],
        ...(parts[2] === undefined ? {} : { threshold: parts[2] }),
      }
}

const additionSpec = (raw: string) => {
  const parts = ADDITION_WHY.exec(raw)
  return parts === null ? criterionSpec(raw) : { ...criterionSpec(parts[1] ?? raw), why: parts[2] }
}

const goalFlags = { criterion: many, addition: many, assumption: many } as const

/**
 * The goal fields of an Intent draft or update that its criterion, addition and removal flags
 * carry.
 */
const goalFields = (args: FlagArgs, update: boolean) => {
  const given = args.values["criterion"] ?? []
  const edits = update
    ? given.flatMap((raw) => {
        const parts = CRITERION_EDIT.exec(raw)
        return parts === null ? [] : [{ id: parts[1], ...criterionSpec(parts[2] ?? "") }]
      })
    : []
  const added = given
    .filter((raw) => !update || !CRITERION_EDIT.test(raw))
    .map((raw) => criterionSpec(raw))
  const additions = (args.values["addition"] ?? []).map((raw) => additionSpec(raw))
  const removals = args.values["remove-criterion"]
  const assumptions = args.values["assumption"]
  return {
    ...(added.length === 0 ? {} : { criteria: added }),
    ...(additions.length === 0 ? {} : { additions }),
    ...(edits.length === 0 ? {} : { editCriteria: edits }),
    ...(removals === undefined ? {} : { removeCriteria: removals }),
    ...(assumptions === undefined ? {} : { assumptions }),
  }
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
        ...goalFlags,
        ...(create
          ? {}
          : { material: toggle, "clear-requirements": toggle, "remove-criterion": many }),
      },
      usage,
    )
    if (create) yield* withoutPositionals(args, usage)
    const id = create ? undefined : yield* optionalIntentId(args, usage)
    const objective = value(args, "objective")
    const requested = args.values["requirement"]
    const clear = args.switches.has("clear-requirements")
    const material = args.switches.has("material")
    if (create && objective === undefined) return yield* invalid(usage, "Missing --objective")
    if (clear && requested !== undefined)
      return yield* invalid(usage, "Use either --requirement or --clear-requirements")
    const requirements = clear ? [] : requested
    const goal = goalFields(args, !create)
    if (
      objective === undefined &&
      requirements === undefined &&
      !material &&
      Object.keys(goal).length === 0
    )
      return yield* invalid(
        usage,
        "Supply --objective, --requirement, --clear-requirements, --criterion, --addition, --remove-criterion, --assumption, or --material",
      )
    const fields = {
      ...(objective === undefined ? {} : { objective }),
      ...(requirements === undefined ? {} : { requirements }),
      ...goal,
    }
    if (create) return { argv: [], input: yield* decode(intent.schemas.create, fields, usage) }
    yield* decode(intent.schemas.update, { ...fields, material }, usage)
    return {
      argv: [...(id === undefined ? [] : [id]), ...(material ? ["--material"] : [])],
      input: fields,
    }
  })

const draftFlags = {
  "role-task": one,
  objective: one,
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

const decodeCriterion = (raw: string, usage: string) => {
  const parts = /^(blocking|advisory):([^:]+):([\s\S]+)$/.exec(raw)
  return parts === null
    ? Effect.fail(
        invalid(usage, "--criterion expects blocking:dimension:text or advisory:dimension:text"),
      )
    : decode(
        Criterion,
        { blocking: parts[1] === "blocking", dimension: parts[2], text: parts[3] },
        usage,
      )
}

const assignmentInput = (command: string, argv: ReadonlyArray<string>, usage: string) =>
  Effect.gen(function* () {
    const args = yield* readAgentFlags(
      argv,
      { ...draftFlags, ...(command === "assignment dispatch" ? { id: one } : {}) },
      usage,
    )
    yield* withoutPositionals(args, usage)
    const id = value(args, "id")
    if (id !== undefined) {
      if (Object.keys(args.values).length !== 1 || args.switches.size !== 0)
        return yield* invalid(usage, "Use --id on its own to dispatch an existing Assignment")
      return { argv: [], input: { id: yield* decode(AssignmentId, id, usage) } }
    }
    const roleTask = value(args, "role-task")
    const objective = value(args, "objective")
    const givenCriteria = args.values["criterion"]
    if (roleTask === undefined) return yield* invalid(usage, "Missing --role-task")
    if (objective === undefined) return yield* invalid(usage, "Missing --objective")
    if (givenCriteria === undefined) return yield* invalid(usage, "Missing --criterion")
    const criteria = yield* Effect.forEach(givenCriteria, (criterion) =>
      decodeCriterion(criterion, usage),
    )
    const operationalPaths = args.values["operational-path"]
    const followUpOf = value(args, "follow-up-of")
    const intentId = value(args, "intent-id")
    const revision = value(args, "intent-revision")
    if (
      revision !== undefined &&
      (!/^[1-9]\d*$/.test(revision) || !Number.isSafeInteger(Number(revision)))
    )
      return yield* invalid(usage, "--intent-revision expects a positive safe integer")
    const list = (flag: string) => args.values[flag] ?? []
    const serves = (args.values["serves"] ?? []).flatMap((given) =>
      given.split(",").map((part) => part.trim()),
    )
    if (serves.some((part) => part === ""))
      return yield* invalid(usage, "--serves expects criterion ids such as c1,c3")
    const draft = {
      roleTask,
      objective,
      criteria,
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
    }
    return { argv: [], input: yield* decode(assignment.schemas.create, draft, usage) }
  })

const reportInput = (command: string, argv: ReadonlyArray<string>, usage: string) =>
  Effect.gen(function* () {
    const close = command === "assignment close"
    const args = yield* readAgentFlags(
      argv,
      close
        ? { outcome: one, accept: one, "report-file": one, "report-json": toggle }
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
      const outcome = yield* decode(assignment.schemas.close.fields.outcome, outcomeArg, usage)
      const json = args.switches.has("report-json")
      if (file === undefined && (outcome === "success" || json))
        return yield* invalid(
          usage,
          "Supply --report-file for a successful result or --report-json",
        )
      const acceptance = value(args, "accept")
      if (acceptance !== undefined) yield* decode(Text, acceptance, usage)
      return {
        argv: [
          id,
          `--outcome=${outcome}`,
          ...(acceptance === undefined ? [] : [`--accept=${acceptance}`]),
          ...(json ? ["--report-json"] : []),
        ],
        ...(file === undefined ? {} : { reportFile: file }),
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

/** Converts the machine CLI's typed flags to existing operation inputs without touching stdin. */
export const adaptAgentInput = (
  path: ReadonlyArray<string>,
  argv: ReadonlyArray<string>,
): Effect.Effect<AgentInput, Usage> => {
  const command = path.join(" ")
  const help = agentInputHelp(path)
  if (help === undefined) return Effect.succeed({ argv })
  if (command === "intent baseline") return baselineInput(argv, help.usage)
  if (path[0] === "intent") return intentInput(command, argv, help.usage)
  if (path[1] === "create" || path[1] === "dispatch")
    return assignmentInput(command, argv, help.usage)
  return reportInput(command, argv, help.usage)
}
