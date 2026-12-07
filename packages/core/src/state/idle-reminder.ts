import { Effect } from "effect"

import { remind, reminderText, snoozeKeys } from "../domain/reminder.ts"
import { countStops, firedWithin, markFired, readCounts, readTouched } from "./reminders.ts"
import { readOpenState } from "./store.ts"

/**
 * The reminder for one idle stop of a session, or undefined when there is nothing to say. The
 * caller has already established that nothing runs for the session and that the stop is not the end
 * of a turn a reminder started. It lists the open Intents and Assignments the session opened or
 * used (see {@link remind}), counts the stop against each live snooze that kept an item out, and
 * records that the session was reminded, so a second stop within `gapMs` stays silent whatever the
 * host says about continuations. Any failure reads as nothing to say: the reminder never blocks a
 * stop.
 */
export const idleReminder = (directory: string, sessionId: string, gapMs: number) =>
  Effect.gen(function* () {
    if (gapMs > 0 && (yield* firedWithin(directory, sessionId, gapMs))) return undefined
    const touched = yield* readTouched(directory, sessionId)
    if (touched.intents.length === 0 && touched.assignments.length === 0) return undefined
    const { project } = yield* readOpenState(directory)
    const counts = yield* readCounts(directory)
    const reminder = remind(project, touched, counts)
    yield* countStops(directory, counts, reminder.snoozed, snoozeKeys(project)).pipe(Effect.ignore)
    if (reminder.intents.length === 0 && reminder.assignments.length === 0) return undefined
    // The marker comes before the text goes out, so a crash after it cannot repeat the reminder.
    yield* markFired(directory, sessionId).pipe(Effect.ignore)
    return reminderText(reminder)
  }).pipe(Effect.orElseSucceed((): string | undefined => undefined))
