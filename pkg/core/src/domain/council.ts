import { Effect, Schema } from "effect"

import { COUNCIL_INTEGRATIONS } from "../config/integrations.ts"
import type { Assignment } from "./assignment.ts"
import { InvalidDraft } from "./errors.ts"
import { decodeInput } from "./input.ts"
import type { Intent } from "./intent.ts"
import type { Reports } from "./personal-fact.ts"
import { Text, Timestamp } from "./primitives.ts"
import { type Change, findAssignment, findIntent, type Project, requireOpen } from "./project.ts"
import { IntendedLaunch } from "./route.ts"

/**
 * What a council member does for the root: `delegate` does an Assignment's work, `review` checks
 * work, `opine` helps decide direction. A member never becomes root and never dispatches.
 */
export const CouncilRole = Schema.Literals(["delegate", "review", "opine"])
/** One council role. */
export type CouncilRole = typeof CouncilRole.Type

/**
 * How a council step ended: the root accepted what the member gave (`accepted`), judged it not
 * usable (`rejected`), the member's run failed (`failed`), or the root stopped it (`stopped`).
 */
export const CouncilOutcome = Schema.Literals(["accepted", "rejected", "failed", "stopped"])
/** One council step outcome. */
export type CouncilOutcome = typeof CouncilOutcome.Type

/**
 * One run of a council member, as the root records it. `member` is the integration the step ran in
 * (its own harness), `launch` the model and effort it was asked to run (`launch.host` is the
 * member), and `result` what came back or why it failed. The record is bookkeeping: it is added
 * only through `assignment council` and `intent council`, never by editing the record.
 *
 * @example
 *   {
 *   member: "codex",
 *   role: "review",
 *   launch: { host: "codex", provider: "openai", model: "gpt-6.3-astra", effort: "xhigh", profile: "normal" },
 *   startedAt: "2026-01-02T03:04:05.000Z",
 *   outcome: "accepted",
 *   result: "No blocking findings.",
 *   }
 */
export const CouncilStep = Schema.Struct({
  member: Schema.Literals(COUNCIL_INTEGRATIONS),
  role: CouncilRole,
  launch: IntendedLaunch,
  startedAt: Timestamp,
  finishedAt: Schema.optionalKey(Timestamp),
  outcome: CouncilOutcome,
  result: Text,
}).check(
  Schema.makeFilter((step) => {
    if (step.launch.host !== step.member)
      return `a council member runs in its own harness: launch.host is ${step.launch.host}, member is ${step.member}`
    if (
      [step.launch.provider, step.launch.model, step.launch.effort].some(
        (word) => word.trim() === "",
      )
    )
      return "launch needs a provider, a model and an effort"
    return step.finishedAt !== undefined && Date.parse(step.finishedAt) < Date.parse(step.startedAt)
      ? `finishedAt ${step.finishedAt} is before startedAt ${step.startedAt}`
      : undefined
  }),
)
/** One recorded council step. */
export type CouncilStep = typeof CouncilStep.Type

/** The step with what the member said as the record takes in a report (see {@link Reports}). */
export const withNeutralResult = <A extends { readonly result: string }>(
  step: A,
  reports: Reports,
): A => ({
  ...step,
  result: reports.neutral(step.result),
})

/**
 * Appends a council step to an Assignment's record. Any Assignment takes one, since a member may
 * delegate, review or opine around it at any point of its life; the step is history and changes
 * nothing else of the record.
 */
export const addAssignmentCouncilStep = (project: Project, assignmentId: string, input: unknown) =>
  Effect.gen(function* () {
    const step = yield* decodeInput(CouncilStep, input)
    const current = yield* findAssignment(project, assignmentId)
    const assignment: Assignment = { ...current, council: [...(current.council ?? []), step] }
    return { assignment, assignments: [assignment] } satisfies Change & { assignment: Assignment }
  })

/**
 * Appends a council step to an open Intent's record. An Intent's list holds `opine` steps, which
 * help set direction outside an Assignment; a delegate or review step belongs to the Assignment it
 * served.
 */
export const addIntentCouncilStep = (project: Project, intentId: string, input: unknown) =>
  Effect.gen(function* () {
    const step = yield* decodeInput(CouncilStep, input)
    const current = yield* findIntent(project, intentId)
    yield* requireOpen(current)
    if (step.role !== "opine")
      return yield* new InvalidDraft({
        message: `An Intent records opine steps, which help set direction; a ${step.role} step belongs to the Assignment it served (assignment council)`,
      })
    const intent: Intent = { ...current, council: [...(current.council ?? []), step] }
    return { intent, intents: [intent] } satisfies Change & { intent: Intent }
  })
