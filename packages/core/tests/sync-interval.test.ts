import { describe, expect, test } from "bun:test"

import { Config } from "@holyagent/core/config/schema.ts"
import {
  DEFAULT_SYNC_INTERVAL,
  isSyncInterval,
  SYNC_INTERVALS,
  syncCron,
} from "@holyagent/core/config/sync-interval.ts"
import { Effect, Schema } from "effect"

/** The accepted periods, written out so a change to the rule shows in this file. */
const ACCEPTED = [1, 2, 3, 4, 5, 6, 10, 12, 15, 20, 30, 60, 120, 180, 240, 360, 480, 720, 1440]

const START = new Date("2026-03-01T00:00:00Z")

/** The next `count` times the pattern fires after `START`, as Bun.cron itself computes them. */
const fires = (pattern: string, count: number): ReadonlyArray<number> => {
  const times: number[] = []
  let from = START
  for (let index = 0; index < count; index += 1) {
    const next = Bun.cron.parse(pattern, from)
    if (next === null) throw new Error(`${pattern} never fires`)
    times.push(next.getTime())
    from = next
  }
  return times
}

describe("syncCron", () => {
  test("accepts exactly the periods the three schedulers repeat evenly", () => {
    expect(SYNC_INTERVALS).toEqual(ACCEPTED)
    expect(DEFAULT_SYNC_INTERVAL).toBe(30)
    expect(isSyncInterval(DEFAULT_SYNC_INTERVAL)).toBe(true)
  })

  test("writes the pattern of each kind of period", () => {
    expect(syncCron(1)).toBe("*/1 * * * *")
    expect(syncCron(30)).toBe("*/30 * * * *")
    expect(syncCron(60)).toBe("0 * * * *")
    expect(syncCron(120)).toBe("0 */2 * * *")
    expect(syncCron(720)).toBe("0 */12 * * *")
    expect(syncCron(1440)).toBe("0 0 * * *")
  })

  for (const minutes of ACCEPTED)
    test(`every ${minutes} minutes: a pattern Bun.cron accepts that fires at exactly that period`, () => {
      const pattern = syncCron(minutes)
      expect(pattern).toBeDefined()
      // Enough firings to cross an hour and a UTC midnight, where an uneven step would show.
      const count = Math.min(Math.ceil((3 * 24 * 60) / minutes), 400)
      const times = fires(pattern ?? "", count)
      const gaps = new Set(times.slice(1).map((time, index) => time - (times[index] ?? 0)))
      expect([...gaps]).toEqual([minutes * 60_000])
    })

  test("keeps every pattern within the 48 triggers a Windows task takes", () => {
    for (const minutes of ACCEPTED) {
      const pattern = syncCron(minutes) ?? ""
      // A minute step that divides the hour is one trigger with a repetition; every other pattern
      // expands to one trigger for each firing of its day.
      if (pattern.startsWith("*/")) continue
      const day = fires(pattern, 48 + 1).filter((time) => time < START.getTime() + 86_400_000)
      expect({ minutes, triggers: day.length <= 48 }).toEqual({ minutes, triggers: true })
    }
  })

  test("refuses a period no scheduler repeats evenly", () => {
    for (const minutes of [
      0,
      -1,
      -30,
      7,
      8,
      9,
      11,
      13,
      14,
      16,
      25,
      45,
      59,
      61,
      90,
      100,
      121,
      150,
      300,
      420,
      600,
      960,
      1000,
      1441,
      2880,
      1.5,
      0.5,
      Number.NaN,
      Number.POSITIVE_INFINITY,
    ]) {
      expect({ minutes, pattern: syncCron(minutes) }).toEqual({ minutes, pattern: undefined })
      expect(isSyncInterval(minutes)).toBe(false)
    }
    expect(isSyncInterval("30")).toBe(false)
    expect(isSyncInterval(undefined)).toBe(false)
  })

  test("the telemetry.syncInterval setting takes the accepted periods and no other", async () => {
    const decodeConfig = (input: unknown) =>
      Effect.runPromise(
        Schema.decodeUnknownEffect(Config, { onExcessProperty: "error" })(input).pipe(
          Effect.map((config) => config.telemetry.syncInterval),
        ),
      )
    const decode = (syncInterval: unknown) => decodeConfig({ telemetry: { syncInterval } })
    expect(await decodeConfig({})).toBe(30)
    for (const minutes of ACCEPTED) expect(await decode(minutes)).toBe(minutes)
    for (const minutes of [0, 7, 45, 90, 1441, 1.5, "30", null])
      await expect(decode(minutes)).rejects.toBeDefined()
  })
})
