import { Effect } from "effect"

import type { Assignment } from "../domain/assignment.ts"
import { remind, reminderText, type SnoozeCounts, snoozeKeys } from "../domain/reminder.ts"
import { isT3Child } from "../domain/t3.ts"
import { artifactFile } from "./artifacts.ts"
import { exists } from "./files.ts"
import {
  countStops,
  firedWithin,
  markFired,
  readCounts,
  readTouched,
  runningChildren,
} from "./reminders.ts"
import { readOpenState } from "./store.ts"
import type { Environment, StateTree } from "./tree.ts"

/**
 * Whether an Assignment waits on a T3 Code thread that has saved no report yet: T3 Code wakes this
 * thread when that one ends, so there is nothing to check before.
 */
const waitsOnThread = (tree: StateTree, env: Environment, { id, specialist }: Assignment) =>
  isT3Child(specialist?.agentId)
    ? artifactFile(env, tree.root, tree.directory, "reports", id).pipe(
        Effect.flatMap(exists),
        Effect.map((saved) => !saved),
      )
    : Effect.succeed(false)

/**
 * The reminder for one idle stop of a session, or undefined when there is nothing to say. The
 * caller has already established that nothing runs for the session and that the stop is not the end
 * of a turn a reminder started. It lists the Running Assignments the session opened or used, work
 * that has no live agent now (see {@link remind}); open records that are not Running are left to the
 * session-start status. It counts the stop against each live snooze that kept an item out, and
 * records that the session was reminded, so a second stop within `gapMs` stays silent whatever the
 * host says about continuations. A child cloud session the session created that is not known to
 * have ended keeps it silent (see {@link runningChildren}), and a T3 Code thread that still works
 * keeps its Assignment out (see {@link waitsOnThread}). Any failure reads as nothing to say: the
 * reminder never blocks a stop.
 */
export const idleReminder = (tree: StateTree, env: Environment, sessionId: string, gapMs: number) =>
  Effect.gen(function* () {
    const { directory } = tree
    if (gapMs > 0 && (yield* firedWithin(directory, sessionId, gapMs))) return undefined
    // A child cloud session this session created is still working, so the session waits on it and
    // is not idle; the stop counts against no snooze either.
    if ((yield* runningChildren(directory, sessionId)).length > 0) return undefined
    const touched = yield* readTouched(directory, sessionId)
    if (touched.assignments.length === 0) return undefined
    const { project } = yield* readOpenState(directory)
    // A counts file nobody can read must not silence every reminder: it reads as no stops counted,
    // and the count that follows writes it anew.
    const counts = yield* readCounts(directory).pipe(Effect.orElseSucceed((): SnoozeCounts => ({})))
    const reminder = remind(project, touched, counts)
    yield* countStops(directory, counts, reminder.snoozed, snoozeKeys(project)).pipe(Effect.ignore)
    const left = yield* Effect.filter(reminder.assignments, (row) =>
      waitsOnThread(tree, env, row).pipe(Effect.map((waits) => !waits)),
    )
    if (left.length === 0) return undefined
    // The marker comes before the text goes out, so a crash after it cannot repeat the reminder.
    yield* markFired(directory, sessionId).pipe(Effect.ignore)
    return reminderText({ ...reminder, assignments: left })
  }).pipe(Effect.orElseSucceed((): string | undefined => undefined))
