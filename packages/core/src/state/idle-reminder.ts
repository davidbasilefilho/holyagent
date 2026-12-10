import { Effect } from "effect"

import { remind, reminderText, type SnoozeCounts, snoozeKeys } from "../domain/reminder.ts"
import {
  countStops,
  firedWithin,
  markFired,
  readCounts,
  readTouched,
  runningChildren,
} from "./reminders.ts"
import { readOpenState } from "./store.ts"

/**
 * The reminder for one idle stop of a session, or undefined when there is nothing to say. The
 * caller has already established that nothing runs for the session and that the stop is not the end
 * of a turn a reminder started. It lists the Running Assignments the session opened or used, work
 * that has no live agent now (see {@link remind}); open records that are not Running are left to the
 * session-start status. It counts the stop against each live snooze that kept an item out, and
 * records that the session was reminded, so a second stop within `gapMs` stays silent whatever the
 * host says about continuations. A child cloud session the session created that is not known to
 * have ended keeps it silent (see {@link runningChildren}). Any failure reads as nothing to say: the
 * reminder never blocks a stop.
 */
export const idleReminder = (directory: string, sessionId: string, gapMs: number) =>
  Effect.gen(function* () {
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
    if (reminder.assignments.length === 0) return undefined
    // The marker comes before the text goes out, so a crash after it cannot repeat the reminder.
    yield* markFired(directory, sessionId).pipe(Effect.ignore)
    return reminderText(reminder)
  }).pipe(Effect.orElseSucceed((): string | undefined => undefined))
