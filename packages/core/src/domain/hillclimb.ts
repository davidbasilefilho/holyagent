import { Data, Schema } from "effect"

import { AdditionWhy, CriterionKind } from "./goal.ts"
import { decodeInput } from "./input.ts"
import { normalizedKey } from "./key.ts"
import { pathProblem } from "./paths.ts"
import { Revision, Text, Timestamp } from "./primitives.ts"

/** The prefix of every generated skill: the skill of the hillclimb `ui` is `hillclimb-ui`. */
export const HILLCLIMB_PREFIX = "hillclimb-"

/** The most hillclimbs a clone should keep approved: each one is a skill listed in every session. */
export const HILLCLIMB_SOFT_LIMIT = 20

/** The longest name: a skill name is 64 characters, and the prefix takes 10. */
const MAX_NAME = 64 - HILLCLIMB_PREFIX.length

/** One line of text: not blank, no line break, at most `max` characters. */
const line = (max: number) =>
  Text.check(Schema.isMaxLength(max), Schema.isPattern(/^[^\r\n]*$/)).annotate({
    description: `one line of at most ${max} characters`,
  })

const Line = line(1000)
const Lines = (most: number) => Schema.Array(Line).check(Schema.isMaxLength(most))

/**
 * The name of a saved hillclimb: lower-case words joined by single hyphens, at most 54 characters,
 * and without `claude` or `anthropic`, which a skills client may refuse in the skill's name
 * (`hillclimb-<name>`).
 */
export const HillclimbName = Schema.String.check(
  Schema.isPattern(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  Schema.isMaxLength(MAX_NAME),
  Schema.makeFilter((name: string) =>
    /claude|anthropic/.test(name)
      ? "a name without claude or anthropic, which a skills client may refuse"
      : undefined,
  ),
)
/** One hillclimb name. */
export type HillclimbName = typeof HillclimbName.Type

/** The id of a check: `k1`, `k2`, and so on, in the order the record lists them. */
export const CheckId = Schema.String.check(Schema.isPattern(/^k[1-9]\d*$/))

/**
 * One thing the loop runs or looks at to tell a better candidate from a worse one. A `command`
 * check names the command; a `rubric` check is judged against the criterion's rubric and an
 * `observation` check by looking at the real behavior. `repeat` is the runs per candidate for a
 * check whose result varies.
 */
export const HillclimbCheck = Schema.Struct({
  id: CheckId,
  judges: Line,
  how: Schema.Literals(["command", "rubric", "observation"]),
  command: Schema.optionalKey(Line),
  repeat: Schema.optionalKey(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 50 }))),
  cost: Schema.optionalKey(Line),
}).check(
  Schema.makeFilter((check) =>
    (check.how === "command") === (check.command !== undefined)
      ? undefined
      : "a command check names its command, and a rubric or observation check names none",
  ),
)
/** One check of a saved hillclimb. */
export type HillclimbCheck = typeof HillclimbCheck.Type

/**
 * One criterion of a saved hillclimb, as the goal of an Intent holds it: a `user` criterion in the
 * user's own words, or an `addition` that says why it is there. `checks` names the checks that
 * judge it, so no criterion is left that nothing can judge.
 */
export const HillclimbCriterion = Schema.Struct({
  text: Line,
  source: Schema.Literals(["user", "addition"]),
  why: Schema.optionalKey(AdditionWhy),
  kind: CriterionKind,
  threshold: Schema.optionalKey(Line),
  stretch: Schema.optionalKey(Line),
  checks: Schema.Array(CheckId).check(Schema.isMinLength(1), Schema.isMaxLength(20)),
}).check(
  Schema.makeFilter((criterion) =>
    (criterion.source === "addition") === (criterion.why !== undefined)
      ? undefined
      : "an addition says why it was added, and a user criterion does not",
  ),
  Schema.makeFilter((criterion) =>
    criterion.stretch === undefined || criterion.threshold !== undefined
      ? undefined
      : "a stretch goes with a target",
  ),
)
/** One criterion of a saved hillclimb. */
export type HillclimbCriterion = typeof HillclimbCriterion.Type

/**
 * When the loop ends: a `target` to reach, a number of trials in a row with no gain, or both. The
 * `ceiling` is the cost or time at which the loop stops and asks the user.
 */
export const HillclimbStop = Schema.Struct({
  target: Schema.optionalKey(Line),
  noGain: Schema.optionalKey(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 50 }))),
  ceiling: Schema.optionalKey(Line),
}).check(
  Schema.makeFilter((stop) =>
    stop.target !== undefined || stop.noGain !== undefined
      ? undefined
      : "a stop rule names a target, a number of trials with no gain, or both",
  ),
)
/** The stop rule of a saved hillclimb. */
export type HillclimbStop = typeof HillclimbStop.Type

/** A path inside the repository: portable, relative and short enough for the Codex goal text. */
const RecordPath = Schema.String.check(
  Schema.isMaxLength(200),
  Schema.makeFilter((path: string) => pathProblem(path) ?? undefined),
)

/**
 * The fields of what a hillclimb says, without its bookkeeping: the situation that loads it
 * (`trigger`, written as the rest of "Use when ..."), its objective, the criteria and the checks
 * that judge them, what a trial may change (`levers`) and what stays fixed (`frozen`), the stop
 * rule and the repository path where trials are recorded (`record`).
 */
export const HillclimbDraftFields = {
  name: HillclimbName,
  title: line(80),
  trigger: line(500),
  objective: line(2000),
  criteria: Schema.Array(HillclimbCriterion).check(Schema.isMinLength(1), Schema.isMaxLength(20)),
  checks: Schema.Array(HillclimbCheck).check(Schema.isMinLength(1), Schema.isMaxLength(20)),
  levers: Lines(30).check(Schema.isMinLength(1)),
  frozen: Lines(30),
  stop: HillclimbStop,
  record: RecordPath,
} as const

/**
 * The first path of a user's home folder in a text, which a state record that may be public never
 * holds.
 */
const HOME_PATH =
  /(?:^|[\s"'`(=])(?:\/home\/[^\s/]+|\/Users\/[^\s/]+|[A-Za-z]:[\\/]Users[\\/][^\s\\/]+)/

type Fields = {
  readonly [K in keyof typeof HillclimbDraftFields]: Schema.Schema.Type<
    (typeof HillclimbDraftFields)[K]
  >
}

/** Every text of a hillclimb, for the checks that read them all. */
const textsOf = (fields: Fields): ReadonlyArray<string> => [
  fields.title,
  fields.trigger,
  fields.objective,
  fields.record,
  ...fields.criteria.flatMap((c) =>
    [c.text, c.threshold, c.stretch].filter((text) => text !== undefined),
  ),
  ...fields.checks.flatMap((c) => [
    c.judges,
    ...(c.command === undefined ? [] : [c.command]),
    ...(c.cost === undefined ? [] : [c.cost]),
  ]),
  ...fields.levers,
  ...fields.frozen,
  ...(fields.stop.target === undefined ? [] : [fields.stop.target]),
  ...(fields.stop.ceiling === undefined ? [] : [fields.stop.ceiling]),
]

/**
 * The first rule of a hillclimb that no field alone can state, or undefined: the check ids are
 * distinct and every criterion names checks that exist, the user's criteria come before the
 * additions (so `c1`, `c2`, ... are the ids an Intent gives them), no two criteria are the same
 * text, and no text holds a user's home folder, since the record may be public.
 */
export const hillclimbProblem = (fields: Fields): string | undefined => {
  const ids = fields.checks.map((check) => check.id)
  const repeated = ids.find((id, index) => ids.indexOf(id) !== index)
  if (repeated !== undefined) return `check ${repeated} is listed twice`
  for (const criterion of fields.criteria) {
    const unknown = criterion.checks.find((id) => !ids.includes(id))
    if (unknown !== undefined)
      return `criterion "${criterion.text}" names check ${unknown}, which the record does not list`
  }
  const firstAddition = fields.criteria.findIndex((criterion) => criterion.source === "addition")
  if (
    firstAddition >= 0 &&
    fields.criteria.slice(firstAddition).some((criterion) => criterion.source === "user")
  )
    return "the user's criteria come before the additions, so their ids are the ones an Intent gives them"
  const keys = fields.criteria.map((criterion) => normalizedKey(criterion.text))
  const same = fields.criteria.find((_, index) => keys.indexOf(keys[index] ?? "") !== index)
  if (same !== undefined) return `criterion "${same.text}" is listed twice`
  const home = textsOf(fields).find((text) => HOME_PATH.test(text))
  if (home !== undefined)
    return `"${home}" names a folder in a user's home, which a saved hillclimb may not hold because it can be shared; write a path inside the repository or a command on the PATH`
  return undefined
}

/**
 * The rules of {@link hillclimbProblem} as a schema check, for any struct that carries the draft's
 * fields.
 */
export const hillclimbRules = Schema.makeFilter((fields: Fields) => hillclimbProblem(fields))

/** A hillclimb as a person or the committed definition gives it: no revision and no times. */
export const HillclimbDraft = Schema.Struct(HillclimbDraftFields).check(hillclimbRules)
/** A decoded hillclimb draft. */
export type HillclimbDraft = typeof HillclimbDraft.Type

/**
 * A saved hillclimb, the record in `hillclimbs/<name>.json` of the state folder. It is a template,
 * not a run: a run is an ordinary Intent that `hillclimb start` creates from it. The revision moves
 * with every change of what it says.
 */
export const Hillclimb = Schema.Struct({
  version: Schema.Literal(1),
  ...HillclimbDraftFields,
  revision: Revision,
  createdAt: Timestamp,
  updatedAt: Timestamp,
}).check(hillclimbRules)
/** A saved hillclimb. */
export type Hillclimb = typeof Hillclimb.Type

/** No saved hillclimb has the name asked for. */
export class UnknownHillclimb extends Data.TaggedError("UnknownHillclimb")<{
  readonly name: string
  readonly known: ReadonlyArray<string>
}> {
  /** The description shown to the user. */
  override get message() {
    return this.known.length === 0
      ? `No hillclimb named ${this.name} is saved`
      : `No hillclimb named ${this.name} is saved; saved: ${this.known.join(", ")}`
  }
}

/**
 * The record came from another clone, or changed since this clone saved or approved it, so no skill
 * is made from it until the user approves it here.
 */
export class HillclimbPending extends Data.TaggedError("HillclimbPending")<{
  readonly name: string
}> {
  /** The description shown to the user. */
  override get message() {
    return `Hillclimb ${this.name} is not approved on this clone: it was saved elsewhere or changed since, and its text would become instructions the model follows`
  }
}

/**
 * A skill folder the hillclimb would write holds a file it must not overwrite: one the user wrote
 * (`foreign`), or a generated one with a hand edit in it (`edited`).
 */
export class HillclimbSkillRefused extends Data.TaggedError("HillclimbSkillRefused")<{
  readonly path: string
  readonly reason: "foreign" | "edited"
}> {
  /** The description shown to the user. */
  override get message() {
    return this.reason === "foreign"
      ? `${this.path} is a skill this clone did not generate, so it is not overwritten`
      : `${this.path} was edited by hand after it was generated, so it is not overwritten`
  }
}

/**
 * Decodes a hillclimb draft strictly: unknown fields are refused, then the rules that need several
 * fields at once. Fails as an InvalidDraft that says what is wrong.
 */
export const decodeDraft = (input: unknown) => decodeInput(HillclimbDraft, input)

/** The stored form of a draft: the version, the draft and the bookkeeping. */
const stamped = (
  draft: HillclimbDraft,
  revision: number,
  createdAt: string,
  updatedAt: string,
): Hillclimb => ({ version: 1, ...draft, revision, createdAt, updatedAt })

/** What a draft says, as one text to compare two drafts by. */
const sayings = (fields: HillclimbDraft): string =>
  JSON.stringify(Schema.encodeSync(HillclimbDraft)(fields))

/**
 * The record a save writes: a new one at revision 1, the same record when the draft says what it
 * already says (so saving twice changes nothing), and otherwise the earlier one with its revision
 * moved and its creation time kept.
 */
export const saveHillclimb = (
  draft: HillclimbDraft,
  earlier: Hillclimb | undefined,
  now: string,
): { readonly record: Hillclimb; readonly changed: boolean } => {
  if (earlier === undefined) return { record: stamped(draft, 1, now, now), changed: true }
  const { version: _version, revision: _revision, createdAt: _c, updatedAt: _u, ...said } = earlier
  if (sayings(said) === sayings(draft)) return { record: earlier, changed: false }
  return {
    record: stamped(draft, earlier.revision + 1, earlier.createdAt, now),
    changed: true,
  }
}

/** The name of the generated skill of a hillclimb. */
export const skillName = (name: string): string => `${HILLCLIMB_PREFIX}${name}`

/**
 * The Intent a start creates from a hillclimb: its objective, one requirement that ties the run to
 * the saved hillclimb, and its criteria with the user's first, which gives them the ids `c1`, `c2`
 * and so on in the record's order.
 */
export const intentDraftOf = (record: Hillclimb) => ({
  objective: record.objective,
  requirements: [
    `Run the saved hillclimb ${record.name} (revision ${record.revision}) as its skill ${skillName(record.name)} defines it.`,
  ],
  criteria: record.criteria
    .filter((criterion) => criterion.source === "user")
    .map((criterion) => ({
      text: criterion.text,
      kind: criterion.kind,
      ...(criterion.threshold === undefined ? {} : { threshold: criterion.threshold }),
      ...(criterion.stretch === undefined ? {} : { stretch: criterion.stretch }),
    })),
  additions: record.criteria
    .filter((criterion) => criterion.source === "addition")
    .map((criterion) => ({
      text: criterion.text,
      kind: criterion.kind,
      why: criterion.why ?? "guardrail",
      ...(criterion.threshold === undefined ? {} : { threshold: criterion.threshold }),
      ...(criterion.stretch === undefined ? {} : { stretch: criterion.stretch }),
    })),
})

/** The most characters Codex takes for a goal. */
export const CODEX_GOAL_LIMIT = 4000

/**
 * The text a Codex user pastes after `/goal` to run a hillclimb persistently: it points at the
 * skill, the Intent and the record, and states what completion means, so the criteria stay in one
 * place. The fields it quotes are bounded by the schema, so it stays within
 * {@link CODEX_GOAL_LIMIT}.
 */
export const codexGoal = (
  record: Hillclimb,
  where: { readonly intentId: string; readonly skillPath: string },
): string => {
  const stops = [
    ...(record.stop.target === undefined ? [] : [`the target is reached (${record.stop.target})`]),
    ...(record.stop.noGain === undefined
      ? []
      : [`${record.stop.noGain} trials in a row bring no gain`]),
  ].join(", or ")
  return [
    `Run the saved hillclimb ${skillName(record.name)} to its stop rule, without stopping to ask while work remains.`,
    `Read ${where.skillPath} completely first. Its criteria and checks are the definition of success; do not redefine them. The Intent is ${where.intentId}, which holds the same criteria.`,
    `Record the baseline with \`holyagent-cli intent baseline\` before the first trial, and log every trial in ${record.record}.`,
    `The goal is complete when ${stops}, and each criterion has evidence in the record set against the baseline. "No obvious work left" is not completion.`,
    record.stop.ceiling === undefined
      ? "Stop and report when a decision only the user can make is needed."
      : `Stop and report when this ceiling is reached or a decision only the user can make is needed: ${record.stop.ceiling}.`,
  ].join("\n")
}
