/** The default number of minutes between background syncs: `telemetry.syncInterval`. */
export const DEFAULT_SYNC_INTERVAL = 30

/** The longest interval: a day. */
const MINUTES_PER_DAY = 24 * 60

/**
 * The cron pattern that fires every `minutes` minutes, evenly, or undefined when none does. One
 * pattern has to be accepted by `Bun.cron` on Linux (crontab), macOS (launchd) and Windows (Task
 * Scheduler), whose 48-trigger limit rules out any pattern that expands into more than 48 start
 * times, and has to fire at an even period, which a cron minute step does only when it divides the
 * hour (a step of 7 fires at :56 and again at :00, four minutes later) and an hour step only when
 * it divides the day. That leaves the divisors of an hour (one trigger with a repetition on
 * Windows), whole hours that divide the day (at most 12 triggers) and the day itself.
 */
export const syncCron = (minutes: number): string | undefined => {
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > MINUTES_PER_DAY) return undefined
  if (minutes < 60) return 60 % minutes === 0 ? `*/${minutes} * * * *` : undefined
  if (minutes % 60 !== 0) return undefined
  const hours = minutes / 60
  if (hours === 1) return "0 * * * *"
  if (hours === 24) return "0 0 * * *"
  return 24 % hours === 0 ? `0 */${hours} * * *` : undefined
}

/** Every number of minutes {@link syncCron} has a pattern for, in ascending order. */
export const SYNC_INTERVALS: ReadonlyArray<number> = Array.from(
  { length: MINUTES_PER_DAY },
  (_, index) => index + 1,
).filter((minutes) => syncCron(minutes) !== undefined)

/** True when `value` is a number of minutes the background sync can be scheduled at. */
export const isSyncInterval = (value: unknown): value is number =>
  typeof value === "number" && syncCron(value) !== undefined

/** What a value of `telemetry.syncInterval` must be, for the message that refuses another. */
export const SYNC_INTERVAL_RULE = `a number of minutes the scheduler can repeat evenly on Linux, macOS and Windows: ${SYNC_INTERVALS.join(", ")}`
