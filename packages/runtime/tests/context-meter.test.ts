import { describe, expect, test } from "bun:test"

import {
  CLOUD_IDENTITY,
  CONTEXT_BUDGET,
  ROOT_TAKEOVER,
  SESSION_REMINDER,
} from "../src/cli/sessioncontext.ts"
import { piContext } from "../src/hooks/pi-context.ts"
import { ROOT_CORE } from "../src/instructions/claude-5.6/root-core.ts"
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
  test("sizes the Claude parts as sessioncontext.test.ts sizes them", () => {
    const row = rowOf("claude-5.6")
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

  test("fills the plugin folder into the Claude row as the hook does, or says the row is unfilled", () => {
    const claudeRoot = "/home/someone/.claude/plugins/cache/holyagent/holyagent/0.4.4"
    const placeholder = "${CLAUDE_PLUGIN_ROOT}"
    const claudeTotal = (m: typeof meter) =>
      m.rows.find((r) => r.family === "claude-5.6")?.total ?? 0
    // The text the hook injects, filled from the environment as `rootCore` fills it.
    const injected = [ROOT_TAKEOVER, ROOT_CORE]
      .join("\n\n")
      .replaceAll(placeholder, () => claudeRoot)
    const filled = contextMeter(ROOT, claudeRoot)
    const row = filled.rows.find((r) => r.family === "claude-5.6")
    expect(filled.claudeRootFilled).toBe(true)
    expect(row?.parts.find(({ part }) => part === "root core")?.chars).toBe(
      ROOT_CORE.replaceAll(placeholder, () => claudeRoot).length,
    )
    expect((row?.parts[0]?.chars ?? 0) + (row?.parts[1]?.chars ?? 0) + 2).toBe(injected.length)
    expect(claudeTotal(filled)).toBeGreaterThan(claudeTotal(meter))
    expect(renderMeterText(filled)).not.toContain("unfilled")
    // Pi rows do not depend on it.
    expect(filled.rows.filter((r) => r.harness === "pi")).toEqual(
      meter.rows.filter((r) => r.harness === "pi"),
    )
    // Without a folder the placeholder is measured and the output says so, in text and JSON.
    expect(meter.claudeRootFilled).toBe(false)
    expect(renderMeterText(meter)).toContain("${CLAUDE_PLUGIN_ROOT} unfilled")
    expect(JSON.parse(renderMeterJson(meter))).toMatchObject({ claudeRootFilled: false })
    expect(JSON.parse(renderMeterJson(filled))).toMatchObject({ claudeRootFilled: true })
  })
})
