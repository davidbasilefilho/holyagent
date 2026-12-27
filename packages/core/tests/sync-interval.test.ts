import { describe, expect, test } from "bun:test"

import { Config } from "@holyagent/core/config/schema.ts"
import { syncCron } from "@holyagent/core/config/sync-interval.ts"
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
  test("gives each accepted period a pattern Bun.cron fires at exactly that period", () => {
    for (const minutes of ACCEPTED) {
      // Enough firings to cross an hour and a UTC midnight, where an uneven step would show.
      const count = Math.min(Math.ceil((3 * 24 * 60) / minutes), 400)
      const times = fires(syncCron(minutes) ?? "", count)
      const gaps = new Set(times.slice(1).map((time, index) => time - (times[index] ?? 0)))
      expect({ minutes, gaps: [...gaps] }).toEqual({ minutes, gaps: [minutes * 60_000] })
    }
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
    for (const minutes of [0, -30, 7, 45, 90, 300, 1441, 1.5, "30", null])
      await expect(decode(minutes)).rejects.toBeDefined()
  })
})
