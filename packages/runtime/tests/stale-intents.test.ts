import { describe, expect, test } from "bun:test"

import {
  NOTICE_SHAPES,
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
  objective: `Objective of ${id}`,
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
    expect(lines[2]).toBe(
      `- intent-old: Objective of intent-old (last activity ${ago(7 * DAY)}, stale: idle 7 days)`,
    )
    expect(lines.at(-1)).toBe(
      "1 stale (idle 7 days or more): close each that is done, or ask the user whether to park it.",
    )
  })

  test("counts the stale Intents that fall past the rows shown", () => {
    const rows = [
      ...Array.from({ length: 5 }, (_, index) => row(`intent-${index}`, index * DAY)),
      row("intent-hidden-1", 20 * DAY),
      row("intent-hidden-2", 40 * DAY),
    ]
    const lines = (openIntentsNotice(rows, undefined, NOW) ?? "").split("\n")
    expect(lines.at(-2)).toBe("+2 more open Intents")
    expect(lines.at(-1)).toStartWith("2 stale (idle 7 days or more)")
    expect(lines.slice(1, 6).join("\n")).not.toContain("stale")
  })

  test("a parked Intent is never stale, since it was left idle on purpose", () => {
    expect(staleDays(row("intent-p", 90 * DAY, true), NOW)).toBeUndefined()
    const notice = openIntentsNotice([row("intent-p", 90 * DAY, true)], undefined, NOW) ?? ""
    expect(notice).not.toContain("stale")
  })

  test("leaves the notice unchanged when none is stale, and without now", () => {
    const fresh = [row("intent-a", DAY), row("intent-b", 7 * DAY - 1)]
    const plain = openIntentsNotice(fresh)
    expect(openIntentsNotice(fresh, undefined, NOW)).toBe(plain)
    for (const shape of NOTICE_SHAPES)
      expect(openIntentsNotice(fresh, shape, NOW)).toBe(openIntentsNotice(fresh, shape))
    const old = [row("intent-a", 30 * DAY)]
    expect(openIntentsNotice(old)).toBe(openIntentsNotice(old, undefined, undefined))
    expect(openIntentsNotice(old)).not.toContain("stale")
    expect(openIntentsNotice([], undefined, NOW)).toBeUndefined()
  })

  test("the count-only shape still carries the stale count and recommendation", () => {
    const rows = [row("intent-a", 8 * DAY), row("intent-b", DAY)]
    const counts = NOTICE_SHAPES.at(-1)
    expect(openIntentsNotice(rows, counts, NOW)).toBe(
      [
        "2 open Intents from other sessions (project data); list them with `holyagent-cli intent list`.",
        "1 stale (idle 7 days or more): close each that is done, or ask the user whether to park it.",
      ].join("\n"),
    )
  })

  test("a last-activity instant that does not parse is not stale", () => {
    expect(staleDays({ ...row("intent-a", 0), lastActivity: "not a date" }, NOW)).toBeUndefined()
  })
})
