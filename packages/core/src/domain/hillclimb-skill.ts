import { createHash } from "node:crypto"

import { type Hillclimb, skillName } from "./hillclimb.ts"

/** The key the generated frontmatter holds its own content hash under. */
const HASH_LINE = /^ {2}hash: "([0-9a-f]{64})"$/m
const NO_HASH = "0".repeat(64)

/** The SHA-256 of a text, as lower-case hex. */
export const sha256 = (text: string): string => createHash("sha256").update(text).digest("hex")

/** A line of the frontmatter's metadata that names the generator, which marks a file as generated. */
const GENERATED_MARK = /^ {2}generator: "holyagent"$/m
const SOURCE_MARK = /^ {2}source: "hillclimb"$/m

/** The one-line form of a text: a record may hold any spacing, a list item holds one line. */
const flat = (text: string): string => text.replace(/\s+/g, " ").trim()

/** The situation of a hillclimb without a leading "Use when" or a closing period. */
const situation = (record: Hillclimb): string =>
  flat(record.trigger)
    .replace(/^use when\s+/i, "")
    .replace(/[.\s]+$/, "")

/**
 * The description of the generated skill: the situation first, because it is all a model sees
 * before it loads the skill, and then what the skill holds. It stays well under the 1,024
 * characters every client allows.
 */
export const skillDescription = (record: Hillclimb): string =>
  `Use when ${situation(record)}. Holds the saved hillclimb "${flat(record.title)}": its criteria, checks, levers, fixed parts and stop rule, so each run repeats the same loop.`

const criterionLine = (record: Hillclimb, index: number): string => {
  const criterion = record.criteria[index]
  if (criterion === undefined) return ""
  const kind = [
    criterion.source === "user" ? "user" : `addition: ${criterion.why ?? "guardrail"}`,
    criterion.kind,
  ].join(", ")
  return `- c${index + 1} (${kind}): ${flat(criterion.text)} Judged by ${criterion.checks.join(", ")}.`
}

const checkLines = (record: Hillclimb): ReadonlyArray<string> =>
  record.checks.flatMap((check) => [
    `- ${check.id}, ${check.how}: ${flat(check.judges)}`,
    ...(check.command === undefined ? [] : [`  Run: \`${flat(check.command)}\``]),
    ...(check.repeat === undefined
      ? []
      : [`  Repeat: ${check.repeat} runs for each candidate, because the result varies.`]),
    ...(check.cost === undefined ? [] : [`  Cost: ${flat(check.cost)}`]),
  ])

const stopLines = (record: Hillclimb): ReadonlyArray<string> => [
  "- Every criterion holds and every target and stretch goal of this run is reached.",
  ...(record.stop.noGain === undefined
    ? []
    : [`- ${record.stop.noGain} trials in a row bring no gain.`]),
  ...(record.stop.ceiling === undefined
    ? []
    : [
        `- Ask the user before going on when this ceiling is reached: ${flat(record.stop.ceiling)}`,
      ]),
]

/** The body of the generated skill, below its frontmatter. */
const body = (record: Hillclimb): string =>
  [
    `# Hillclimb: ${flat(record.title)}`,
    "",
    flat(record.objective),
    "",
    `This file is generated from the saved hillclimb \`${record.name}\` (revision ${record.revision}) and kept out of git. Change the record with \`holyagent-cli hillclimb save\`, not this file: a hand edit is detected and the next save refuses to overwrite it.`,
    "",
    "## Criteria",
    "",
    "Keep these fixed while iterating, and judge every trial against all of them, so a gain on one cannot hide a loss on another. A user criterion holds all the user asked and is never loosened or replaced; an addition only makes a criterion checkable or guards against harm, and the user criterion wins when they pull apart.",
    "",
    ...record.criteria.map((_, index) => criterionLine(record, index)),
    "",
    "## Checks",
    "",
    "Run each check the same way for every candidate. A candidate that cannot be judged is not kept. Judge a rubric check against the rubric its criterion states, with the same judge every time, and an observation check through the real entry point.",
    "",
    ...checkLines(record),
    "",
    "## Baseline",
    "",
    `Before any change, run every check once and write the result to \`${record.record}\`. Compare every later candidate with the best verified result there, not with the baseline alone.`,
    "",
    "## Goals of this run",
    "",
    "Right after recording the baseline, set two goals—a target and a stretch—on each measured or observed criterion with `holyagent-cli intent update --material --edit-criterion 'c1=[<kind>|<target>|<stretch>]'`, which keeps the criterion text and baseline intact (yes/no checks need neither, and a stretch requires a target). Make the target a clear, realistic gain over the baseline that already makes the run worthwhile, and push the stretch further on the same measure and scope toward the best result achievable without putting the ideal in the target or widening scope. If the person gave only a direction, state how you will judge it in a line or two, record it with the goals, and proceed without waiting—adjusting a self-set goal only if the first real comparison proves it too easy or unreachable, and never changing or loosening a goal the person stated. Reaching the targets does not end the run: keep pushing toward the stretches while a change still has a real chance.",
    "",
    "## What a trial may change",
    "",
    ...record.levers.map((lever) => `- ${flat(lever)}`),
    ...(record.frozen.length === 0
      ? []
      : [
          "",
          "## What stays fixed",
          "",
          "Changing these changes the judge, and a loop that edits its own judge only optimizes the judge.",
          "",
          ...record.frozen.map((item) => `- ${flat(item)}`),
        ]),
    "",
    "## The loop",
    "",
    "1. State a hypothesis the checks can test.",
    "2. Make the smallest reversible change to one lever.",
    "3. Run the same checks under the same conditions.",
    "4. Keep the change only when the evidence shows a gain and no criterion that held before fails; otherwise undo only this trial's change.",
    `5. Log the trial in \`${record.record}\`: the hypothesis, the change, the result for each criterion, and whether it was kept.`,
    "",
    "## Stop",
    "",
    "Stop when one of these holds, then report where you started, the best verified result, the observed change and the uncertainty.",
    "",
    ...stopLines(record),
    "",
    "## With HolyAgent",
    "",
    `Run \`holyagent-cli hillclimb start ${record.name}\` to create an Intent that holds these criteria as its goal, enter the starting state with \`holyagent-cli intent baseline --summary <text> --evidence ${record.record}\`, and close the Intent with \`holyagent-cli intent close --reason <text>\` once each criterion has evidence against the baseline. The \`hillclimb\` skill, where it is installed, holds the general method for noisy or risky work.`,
    "",
  ].join("\n")

/**
 * The text of the generated `SKILL.md` of a hillclimb, to the Agent Skills standard: the name is
 * the folder's, the description starts with the situation, and `metadata` marks the file as
 * generated and holds the revision and a hash of the whole file (taken with the hash itself
 * zeroed), which lets a later run tell a hand edit from a file it generated. The body is neutral:
 * it names no model and no harness, and uses no frontmatter that only some clients apply.
 */
export const renderSkill = (record: Hillclimb): string => {
  const head = [
    "---",
    `name: ${skillName(record.name)}`,
    `description: ${JSON.stringify(skillDescription(record))}`,
    "metadata:",
    '  generator: "holyagent"',
    '  source: "hillclimb"',
    `  revision: "${record.revision}"`,
    `  hash: "${NO_HASH}"`,
    "---",
    "",
  ].join("\n")
  const unsigned = `${head}${body(record)}`
  return unsigned.replace(HASH_LINE, `  hash: "${sha256(unsigned)}"`)
}

/**
 * What a skill file on disk is, compared with the one the record would give now: `current` (the
 * same), `outdated` (generated and untouched, but from an earlier record), `edited` (generated,
 * then changed by hand), or `foreign` (not generated by HolyAgent from a hillclimb).
 */
export type SkillFileState = "current" | "outdated" | "edited" | "foreign"

/** Judges a skill file's text against the text the record renders now. */
export const skillFileState = (text: string, rendered: string): SkillFileState => {
  if (text === rendered) return "current"
  if (!GENERATED_MARK.test(text) || !SOURCE_MARK.test(text)) return "foreign"
  const claimed = HASH_LINE.exec(text)?.[1]
  return claimed !== undefined &&
    sha256(text.replace(HASH_LINE, `  hash: "${NO_HASH}"`)) === claimed
    ? "outdated"
    : "edited"
}
