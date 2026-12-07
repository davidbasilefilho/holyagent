import { describe, expect, test } from "bun:test"

import {
  bareContext,
  CLOUD_IDENTITY,
  CONTEXT_BUDGET,
  ROOT_TAKEOVER,
  SESSION_REMINDER,
} from "../src/cli/sessioncontext.ts"
import { piContext } from "../src/hooks/pi-context.ts"
import { ROOT_CORE } from "../src/instructions/claude-5.5/root-core.ts"
import { FAMILIES } from "../src/instructions/families.ts"
import {
  contextMeter,
  renderMeterJson,
  renderMeterText,
  STATUS_HEADROOM,
} from "../src/instructions/meter.ts"

const ROOT = "/opt/holyagent/pi"
const meter = contextMeter(ROOT)
const rowOf = (family: string) => {
  const found = meter.rows.find((row) => row.family === family)
  if (found === undefined) throw new Error(`no row for ${family}`)
  return found
}

describe("the context meter", () => {
  test("lists every family once, with its harness, and the budget the tests use", () => {
    expect(meter.rows.map(({ family }) => family).toSorted()).toEqual([...FAMILIES].toSorted())
    expect(rowOf("claude-5.5").harness).toBe("claude")
    for (const family of ["kimi-k3.1", "gpt-6", "gpt-6.2"]) expect(rowOf(family).harness).toBe("pi")
    expect(meter.budget).toBe(CONTEXT_BUDGET)
    expect(meter.headroom).toBe(1000)
    for (const row of meter.rows) {
      expect(row.budget).toBe(CONTEXT_BUDGET)
      expect(row.staticLimit).toBe(CONTEXT_BUDGET - STATUS_HEADROOM)
    }
  })

  test("sizes the Claude parts as sessioncontext.test.ts sizes them", () => {
    const row = rowOf("claude-5.5")
    expect(row.parts).toEqual([
      { part: "root core", chars: ROOT_CORE.length },
      { part: "takeover", chars: ROOT_TAKEOVER.length },
      { part: "cloud identity", chars: CLOUD_IDENTITY.length },
      { part: "session reminder", chars: SESSION_REMINDER.length },
    ])
    // The headroom test's own measure: the four static parts joined with a blank line.
    const fixed = [ROOT_CORE, ROOT_TAKEOVER, CLOUD_IDENTITY, SESSION_REMINDER].join("\n\n")
    expect(row.total).toBe(fixed.length)
    expect(row.remaining).toBe(CONTEXT_BUDGET - 1000 - fixed.length)
    expect(row.withinLimit).toBe(fixed.length <= CONTEXT_BUDGET - 1000)
  })

  test("sizes each Pi family as the context the extension builds for a session role", () => {
    for (const family of ["kimi-k3.1", "gpt-6", "gpt-6.2"] as const) {
      const row = rowOf(family)
      expect(row.parts.map(({ part }) => part)).toEqual(["root core", "session reminder"])
      expect(row.total).toBe((piContext("session", ROOT, undefined, family) ?? "").length)
      expect(row.total).toBe(row.parts.reduce((sum, { chars }) => sum + chars, 0) + 2)
    }
  })

  test("the Claude parts without the cloud identity are the bare context of a main thread", () => {
    const row = rowOf("claude-5.5")
    const bare = bareContext(ROOT_CORE).length
    const sum = (names: ReadonlyArray<string>) =>
      row.parts.filter(({ part }) => names.includes(part)).reduce((n, { chars }) => n + chars, 0)
    expect(bare).toBe(sum(["root core", "session reminder"]) + 2)
  })

  test("the install path of Pi changes its core's size, so the meter takes it", () => {
    const longer = contextMeter(`${ROOT}/${"nested/".repeat(10)}`)
    const kimi = (m: typeof meter) => m.rows.find((row) => row.family === "kimi-k3.1")?.total ?? 0
    expect(kimi(longer)).toBeGreaterThan(kimi(meter))
  })

  test("reports the room left or the excess of each row, and keeps Claude within its limit", () => {
    expect(rowOf("claude-5.5").withinLimit).toBe(true)
    const text = renderMeterText(meter)
    for (const row of meter.rows) {
      expect(row.remaining).toBe(row.staticLimit - row.total)
      const room = row.withinLimit ? `${row.remaining} left` : `${-row.remaining} over`
      expect(text).toContain(
        `(${room.replace(/^\d+/, (digits) => Number(digits).toLocaleString("en-US"))})`,
      )
    }
  })

  test("renders text and JSON that carry the same sizes", () => {
    const text = renderMeterText(meter)
    const json = JSON.parse(renderMeterJson(meter)) as typeof meter
    expect(json).toEqual(JSON.parse(JSON.stringify(meter)))
    const claude = rowOf("claude-5.5")
    expect(text).toContain("claude-5.5 on claude:")
    expect(text).toContain(`  root core: ${claude.parts[0]?.chars.toLocaleString("en-US")}`)
    expect(text).toContain(`static total: ${claude.total.toLocaleString("en-US")} of 8,400`)
    expect(text).toContain("Context budget 9,400 characters")
  })
})
