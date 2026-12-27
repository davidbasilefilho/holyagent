import { describe, expect, test } from "bun:test"

import {
  openIntentsNotice,
  type OtherIntent,
  STALE_DAYS,
  staleDays,
} from "../../core/src/domain/reminder.ts"

const DAY = 24 * 60 * 60 * 1000
const NOW = "2026-03-20T12:00:00.000Z"
const ago = (ms: number) => new Date(Date.parse(NOW) - ms).toISOString()

const row = (id: string, idle: number, parked = false): OtherIntent => ({
  id,
  lastActivity: ago(idle),
  parked,
})

describe("stale open Intents in the session-start notice", () => {
  test("an Intent idle for exactly 7 days is stale, and one a millisecond short of it is not", () => {
    expect(STALE_DAYS).toBe(7)
    expect(staleDays(row("intent-a", 7 * DAY), NOW)).toBe(7)
    expect(staleDays(row("intent-a", 7 * DAY - 1), NOW)).toBeUndefined()
    expect(staleDays(row("intent-a", 7 * DAY + 1), NOW)).toBe(7)
    expect(staleDays(row("intent-a", 30 * DAY + 5 * 60 * 60 * 1000), NOW)).toBe(30)
  })

  test("marks the stale row, counts it and recommends closing it or asking about parking it", () => {
    const lines = (
      openIntentsNotice([row("intent-new", DAY), row("intent-old", 7 * DAY)], undefined, NOW) ?? ""
    ).split("\n")
    expect(lines[1]).not.toContain("stale")
    expect(lines[2]).toBe(`- intent-old: last activity ${ago(7 * DAY)}, stale: idle 7 days`)
    expect(lines.at(-1)).toBe(
      "1 stale (idle 7 days or more): close each that is done, or ask the user whether to park it.",
    )
  })

  test("a parked Intent is never stale, since it was left idle on purpose", () => {
    expect(staleDays(row("intent-p", 90 * DAY, true), NOW)).toBeUndefined()
    const notice = openIntentsNotice([row("intent-p", 90 * DAY, true)], undefined, NOW) ?? ""
    expect(notice).not.toContain("stale")
  })
})
