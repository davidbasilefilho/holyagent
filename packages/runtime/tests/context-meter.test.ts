import { describe, expect, test } from "bun:test"

import { contextMeter, renderMeterJson, renderMeterText } from "../src/instructions/meter.ts"
import { CODEX_ROOT_TEXT } from "../src/setup/codex/assets.ts"

const ROOT = "/opt/holyagent/pi"
const meter = contextMeter(ROOT)
const rowOf = (family: string) => {
  const found = meter.rows.find((row) => row.family === family)
  if (found === undefined) throw new Error(`no row for ${family}`)
  return found
}

describe("the context meter", () => {
  test("sizes Codex's root text, the AGENTS.md of its profile, in bytes against project_doc_max_bytes", () => {
    const row = meter.rows.find(({ harness }) => harness === "codex")
    if (row === undefined) throw new Error("no row for the codex harness")
    const bytes = new TextEncoder().encode(CODEX_ROOT_TEXT).length
    expect(row.family).toBe("gpt-6.2")
    expect(row.unit).toBe("bytes")
    expect(row.parts).toEqual([{ part: "root text", chars: bytes }])
    expect(row.total).toBe(bytes)
    expect(row.budget).toBe(32 * 1024)
    expect(row.staticLimit).toBe(32 * 1024)
    // The row counts bytes, not characters: the text holds multi-byte characters, so the two differ.
    expect(bytes).toBeGreaterThan(CODEX_ROOT_TEXT.length)
    // The text carries most of the GPT-6.2 root, so the row reports its room or its excess, and the
    // two agree: a negative remainder is exactly an over-limit row.
    expect(row.remaining).toBe(32 * 1024 - bytes)
    expect(row.withinLimit).toBe(row.remaining >= 0)
    expect(
      JSON.parse(renderMeterJson(meter)).rows.map((r: { harness: string }) => r.harness),
    ).toContain("codex")
    expect(renderMeterText(meter)).toContain(
      `static total: ${bytes.toLocaleString("en-US")} of 32,768 bytes`,
    )
  })

  test("the root text agy is sent to read fits the reads it is asked for", () => {
    const row = rowOf("gemini-4")
    expect(row.harness).toBe("agy")
    expect(row.withinLimit).toBe(true)
  })

  test("reports the room left or the excess of each row, and keeps Claude within its limit", () => {
    expect(rowOf("claude-5.6").withinLimit).toBe(true)
    const text = renderMeterText(meter)
    for (const row of meter.rows) {
      expect(row.remaining).toBe(row.staticLimit - row.total)
      const room = row.withinLimit ? `${row.remaining} left` : `${-row.remaining} over`
      expect(text).toContain(
        `(${room.replace(/^\d+/, (digits) => Number(digits).toLocaleString("en-US"))})`,
      )
    }
  })
})
