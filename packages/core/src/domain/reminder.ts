import { Effect, Schema } from "effect"

import type { Assignment } from "./assignment.ts"
import { InvalidTransition } from "./errors.ts"
import type { CriterionId } from "./goal.ts"
import { decodeInput } from "./input.ts"
import type { Intent } from "./intent.ts"
import { Text, Timestamp } from "./primitives.ts"
import { clip, DATA_NOTICE, OBJECTIVE_CHARS } from "./project-data.ts"
import { type Change, findAssignment, findIntent, type Project, requireOpen } from "./project.ts"

/**
 * The most idle stops one snooze can skip. A snooze is a short pause, so a number past this reads
 * as a mistake, and a record that carries one is refused; for work the user leaves open on purpose,
 * an Intent is parked.
 */
export const MAX_SNOOZE_STOPS = 100

/**
 * The user's approval to leave an Intent or Assignment out of the end-of-work reminder for a number
 * of idle stops. The count of stops already passed is per clone (see `state/reminders.ts`); this
 * record holds what the user approved, in their words, so it travels with the state.
 */
export const Snooze = Schema.Struct({
  /** How many idle stops pass without the reminder, as the user chose when asked. */
  stops: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: MAX_SNOOZE_STOPS })),
  /** The user's words that approved the snooze. */
  userAnswer: Text,
  at: Timestamp,
})
/** A snooze record. */
export type Snooze = typeof Snooze.Type

/**
 * The user's approval to leave an unsolved Intent open with no reminder until it is resumed. The
 * reason is the user's; the answer quotes their approval.
 */
export const Parked = Schema.Struct({
  reason: Text,
  userAnswer: Text,
  at: Timestamp,
})
/** A park record. */
export type Parked = typeof Parked.Type

/** What a snooze needs from the caller: the stops the user chose and their approval. */
export const SnoozeInput = Schema.Struct({ stops: Snooze.fields.stops, userAnswer: Text })
/** A decoded snooze input. */
export type SnoozeInput = typeof SnoozeInput.Type

/** What a park needs from the caller: the user's reason and their approval. */
export const ParkInput = Schema.Struct({ reason: Text, userAnswer: Text })
/** A decoded park input. */
export type ParkInput = typeof ParkInput.Type

/** True for an Assignment that still waits on the root: Ready, Running, or Succeeded unaccepted. */
export const isOpenAssignment = (assignment: Assignment): boolean =>
  assignment.state === "Ready" ||
  assignment.state === "Running" ||
  (assignment.state === "Succeeded" && assignment.acceptance === undefined)

/**
 * Snoozes an open, unparked Intent: its reminder, and the goal criteria listed under it, stay out
 * for the stops the user chose. A repeat replaces the earlier snooze.
 */
export const snoozeIntent = (project: Project, intentId: string, input: SnoozeInput, now: string) =>
  Effect.gen(function* () {
    const request = yield* decodeInput(SnoozeInput, input)
    const at = yield* decodeInput(Timestamp, now)
    const current = yield* findIntent(project, intentId)
    yield* requireOpen(current)
    if (current.parked !== undefined)
      return yield* new InvalidTransition({ id: intentId, state: "parked", action: "snooze" })
    const intent: Intent = { ...current, snooze: { ...request, at } }
    return { intent, intents: [intent] } satisfies Change & { intent: Intent }
  })

/** Snoozes an open Assignment of an open Intent; a repeat replaces the earlier snooze. */
export const snoozeAssignment = (
  project: Project,
  assignmentId: string,
  input: SnoozeInput,
  now: string,
) =>
  Effect.gen(function* () {
    const request = yield* decodeInput(SnoozeInput, input)
    const at = yield* decodeInput(Timestamp, now)
    const current = yield* findAssignment(project, assignmentId)
    yield* requireOpen(yield* findIntent(project, current.intentId))
    if (!isOpenAssignment(current))
      return yield* new InvalidTransition({
        id: assignmentId,
        state: current.state === "Succeeded" ? "accepted" : current.state,
        action: "snooze",
      })
    const assignment: Assignment = { ...current, snooze: { ...request, at } }
    return { assignment, assignments: [assignment] } satisfies Change & {
      assignment: Assignment
    }
  })

/**
 * Parks an open Intent: it and its Assignments leave the reminder until {@link resumeIntent}. It
 * replaces a snooze, which a parked Intent does not need.
 */
export const parkIntent = (project: Project, intentId: string, input: ParkInput, now: string) =>
  Effect.gen(function* () {
    const request = yield* decodeInput(ParkInput, input)
    const at = yield* decodeInput(Timestamp, now)
    const { snooze: _snooze, ...current } = yield* findIntent(project, intentId)
    yield* requireOpen(current)
    if (current.parked !== undefined)
      return yield* new InvalidTransition({ id: intentId, state: "parked", action: "park" })
    const intent: Intent = { ...current, parked: { ...request, at } }
    return { intent, intents: [intent] } satisfies Change & { intent: Intent }
  })

/** Resumes a parked Intent, so the reminder lists it again. */
export const resumeIntent = (project: Project, intentId: string) =>
  Effect.gen(function* () {
    const { parked, ...current } = yield* findIntent(project, intentId)
    yield* requireOpen(current)
    if (parked === undefined)
      return yield* new InvalidTransition({ id: intentId, state: "not parked", action: "resume" })
    const intent: Intent = current
    return { intent, intents: [intent] } satisfies Change & { intent: Intent }
  })

/** The Intents and Assignments a session opened or used, by id. */
export interface Touched {
  readonly intents: ReadonlyArray<string>
  readonly assignments: ReadonlyArray<string>
}

/** Idle stops already counted against each snooze, by {@link snoozeKey}. */
export type SnoozeCounts = Readonly<Record<string, number>>

/**
 * The key of a snooze in {@link SnoozeCounts}: the record id and the instant the snooze was made, so
 * a new snooze of the same item starts from zero.
 */
export const snoozeKey = (id: string, snooze: Snooze): string => `${id}@${snooze.at}`

const snoozeLive = (id: string, snooze: Snooze | undefined, counts: SnoozeCounts): boolean =>
  snooze !== undefined && (counts[snoozeKey(id, snooze)] ?? 0) < snooze.stops

/** The keys of every snooze in the project: what {@link SnoozeCounts} keeps, the rest is dropped. */
export const snoozeKeys = (project: Project): ReadonlyArray<string> => [
  ...project.intents.flatMap((row) =>
    row.snooze === undefined ? [] : [snoozeKey(row.id, row.snooze)],
  ),
  ...project.assignments.flatMap((row) =>
    row.snooze === undefined ? [] : [snoozeKey(row.id, row.snooze)],
  ),
]

/**
 * The goal criteria of an Intent with no accepted support at its live revision: an Assignment that
 * served one and was accepted at this revision supports it.
 */
export const openCriteria = (project: Project, intent: Intent): ReadonlyArray<CriterionId> => {
  const supported = new Set(
    project.assignments
      .filter((row) => row.intentId === intent.id && row.acceptance?.revision === intent.revision)
      .flatMap((row) => row.acceptance?.goal?.map(({ criterion }) => criterion) ?? []),
  )
  return (intent.goal?.criteria ?? []).map(({ id }) => id).filter((id) => !supported.has(id))
}

/** One open Intent of a reminder, with the goal criteria that still lack support. */
export interface OpenIntent {
  readonly intent: Intent
  readonly criteria: ReadonlyArray<CriterionId>
}

/** What the end-of-work reminder lists, and the snoozes the stop counted. */
export interface Reminder {
  readonly intents: ReadonlyArray<OpenIntent>
  readonly assignments: ReadonlyArray<Assignment>
  /** The {@link snoozeKey} of every live snooze that kept an item out: one stop counts against each. */
  readonly snoozed: ReadonlyArray<string>
}

const byId = <T extends { readonly id: string }>(rows: ReadonlyArray<T>): Array<T> =>
  rows.toSorted((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))

/**
 * The items to remind about: the open Intents and open Assignments the session opened or used. A
 * closed Intent, a parked one and everything of it, and an item with a live snooze stay out; each
 * live snooze that kept an item out is listed in `snoozed`.
 */
export const remind = (project: Project, touched: Touched, counts: SnoozeCounts): Reminder => {
  const intents = new Set(touched.intents)
  const assignments = new Set(touched.assignments)
  const eligible = new Set(
    project.intents
      .filter((row) => row.state === "Open" && row.parked === undefined)
      .map((row) => row.id),
  )
  const snoozed: Array<string> = []
  const listed = (id: string, snooze: Snooze | undefined): boolean => {
    if (!snoozeLive(id, snooze, counts) || snooze === undefined) return true
    snoozed.push(snoozeKey(id, snooze))
    return false
  }
  return {
    intents: byId(project.intents.filter((row) => eligible.has(row.id) && intents.has(row.id)))
      .filter((row) => listed(row.id, row.snooze))
      .map((intent) => ({ intent, criteria: openCriteria(project, intent) })),
    assignments: byId(
      project.assignments.filter(
        (row) => assignments.has(row.id) && isOpenAssignment(row) && eligible.has(row.intentId),
      ),
    ).filter((row) => listed(row.id, row.snooze)),
    snoozed,
  }
}

const oneLine = (text: string, limit: number): string =>
  clip(text.replace(/\s+/g, " ").trim(), limit)

/**
 * The text that makes the root settle what is listed: close or update it, or ask the user whether
 * to snooze or park it. It names the commands and says an answer must be the user's own. The
 * objectives come from records on the shared state branch, so each is cut to the length the session
 * context allows and the list is marked as project data, not instructions.
 */
export const reminderText = (reminder: Reminder): string =>
  [
    "holyagent: this session opened or used work that is still open, and nothing runs now (no subagent, background task or scheduled wakeup).",
    "Settle each item before you stop: close or accept it, or update it. If the user wants it left open, ask them with your question tool, one question per item, whether to snooze it (they choose how many idle stops pass without this reminder) or, for an Intent, park it (they give the reason; it stays out until resumed). Record only an answer the user gave, quoting their words:",
    '  holyagent-cli intent snooze <id> --stops <n> --user-answer "<their words>"',
    '  holyagent-cli assignment snooze <id> --stops <n> --user-answer "<their words>"',
    '  holyagent-cli intent park <id> --reason "<their reason>" --user-answer "<their words>"; holyagent-cli intent resume <id>',
    "Never snooze or park on your own, and never stop with these open without having asked.",
    DATA_NOTICE,
    ...(reminder.intents.length === 0
      ? []
      : [
          "Open Intents:",
          ...reminder.intents.map(
            ({ intent, criteria }) =>
              `- ${intent.id} (revision ${intent.revision}): ${oneLine(intent.objective, OBJECTIVE_CHARS)}${criteria.length === 0 ? "" : `; goal criteria without accepted support: ${criteria.join(", ")}`}`,
          ),
        ]),
    ...(reminder.assignments.length === 0
      ? []
      : [
          "Open Assignments:",
          ...reminder.assignments.map(
            (row) =>
              `- ${row.id} [${row.state === "Succeeded" ? "Succeeded, not accepted" : row.state}] ${row.roleTask}: ${oneLine(row.objective, OBJECTIVE_CHARS)}`,
          ),
        ]),
  ].join("\n")
