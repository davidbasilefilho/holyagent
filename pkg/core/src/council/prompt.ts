import { renderPrompt } from "../api/report.ts"
import type { Assignment } from "../domain/assignment.ts"
import type { GoalCriterion } from "../domain/goal.ts"
import type { Intent } from "../domain/intent.ts"
import { SCORECARD_REQUEST } from "./scorecard.ts"

/**
 * The most characters of a diff a review prompt carries. A larger diff is refused instead of cut,
 * since a review of half a change judges something the root did not ask about; the root narrows the
 * range.
 */
export const MAX_DIFF_CHARS = 300_000

/** What every member is told first: who it is, and that its answer is text the root judges. */
const PREFACE =
  "You are a member of a council of coding agents. Another agent, the root, asked you for one piece of work, and your answer goes back to it as text that it judges. You are not the root: do not plan or dispatch work, do not create or change Intents or Assignments, and do not run holyagent or holyagent-cli."

const READ_ONLY =
  "This run is read-only: read, search and list files, and change nothing. Say for each claim whether you read it or ran it."

const section = (heading: string, items: ReadonlyArray<string>): ReadonlyArray<string> =>
  items.length === 0 ? [] : [`${heading}:`, ...items.map((item) => `- ${item}`)]

/** A code fence longer than any run of backticks in `text`, so the text cannot close it. */
const fenceFor = (text: string): string => {
  let longest = 2
  for (const run of text.matchAll(/`+/g)) longest = Math.max(longest, run[0].length)
  return "`".repeat(longest + 1)
}

const goalLines = (goal: ReadonlyArray<GoalCriterion>) =>
  goal.map(
    ({ id, text, kind, target }) =>
      `${id} [${kind}${target === undefined ? "" : `, ${target}`}] ${text}`,
  )

/**
 * The prompt of a `review` run: the Assignment's objective, scope, constraints, acceptance criteria
 * and evidence as the brief gives them, the scorecard it ends with (see `scorecard.ts`), then the
 * diff the root saved, in a fence the diff cannot close, and its range when the root names one.
 */
export const reviewPrompt = (
  assignment: Assignment,
  goal: ReadonlyArray<GoalCriterion>,
  change: { readonly diff: string; readonly range?: string | undefined },
): string => {
  const fence = fenceFor(change.diff)
  return [
    PREFACE,
    READ_ONLY,
    `Task: review the work of Assignment ${assignment.id} (${assignment.roleTask}) against its acceptance criteria. Report each finding with its file and line, the concrete failure scenario and the fix, then what you checked and found fine. Say plainly when nothing blocks the criteria.`,
    `Objective: ${assignment.objective}`,
    ...section("Scope", assignment.scope),
    ...section("Constraints", assignment.constraints),
    ...(assignment.criteria.length === 0
      ? []
      : [
          "Acceptance criteria:",
          ...assignment.criteria.map(
            ({ text, blocking, dimension }, index) =>
              `${index + 1}. [${blocking ? "blocking" : "non-blocking"}] ${text} (${dimension})`,
          ),
        ]),
    ...section("Required evidence", assignment.evidence),
    ...section("Goal criteria this Assignment serves", goalLines(goal)),
    ...SCORECARD_REQUEST,
    change.range === undefined
      ? "The change under review:"
      : `The change under review (${change.range}):`,
    `${fence}diff`,
    change.diff.replace(/\n$/, ""),
    fence,
  ].join("\n")
}

/**
 * The prompt of a `delegate` run: the Assignment's own brief text (see `renderPrompt`) naming
 * `workTree` as the only place to work, after what a member is and where its changes go.
 */
export const delegatePrompt = (
  assignment: Assignment,
  goal: ReadonlyArray<GoalCriterion>,
  workTree: string,
): string =>
  [
    PREFACE,
    `Task: do the work of the Assignment below. Work only in the work tree it names, a copy of the repository made for you; leave your changes there uncommitted, since the root reads them from it. Your answer is the report: what you changed, the checks you ran and what they showed, then an \`evidence:\` line followed by one \`<criterion number or evidence label>: <support>\` line for each blocking criterion and required evidence label.`,
    "",
    renderPrompt(assignment, "council member", goal, { root: workTree }),
  ].join("\n")

/**
 * The prompt of an `opine` run: the Intent's objective, requirements, status and goal criteria,
 * then the root's question.
 */
export const opinePrompt = (intent: Intent, question: string): string =>
  [
    PREFACE,
    READ_ONLY,
    "Task: help the root decide direction. Answer the question below with a recommendation. Give each reason with what it rests on: the file and line you read, a measurement, or that it is your judgment. Name the measurement or fact that would change your mind, and how easy your choice is to undo.",
    `Objective of the work: ${intent.objective}`,
    ...section("Requirements", intent.requirements),
    ...(intent.status === undefined ? [] : [`Status: ${intent.status}`]),
    ...section("Goal criteria", goalLines(intent.goal?.criteria ?? [])),
    "Question:",
    question,
  ].join("\n")
