import { describe, expect, test } from "bun:test"

import {
  bareContext,
  CLOUD_IDENTITY,
  CONTEXT_BUDGET,
  ROOT_TAKEOVER,
  SESSION_REMINDER,
} from "../src/cli/sessioncontext.ts"
import { piContext } from "../src/hooks/pi-context.ts"
import { ROOT_CORE } from "../src/instructions/claude-5.6/root-core.ts"
import { FAMILIES } from "../src/instructions/families.ts"
import {
  contextMeter,
  renderMeterJson,
  renderMeterText,
  STATUS_HEADROOM,
} from "../src/instructions/meter.ts"
import { AGY_READ_BYTES } from "../src/setup/agy/instructions.ts"
import { CODEX_PROJECT_DOC_BYTES, CODEX_ROOT_TEXT } from "../src/setup/codex/assets.ts"

const ROOT = "/opt/holyagent/pi"
const meter = contextMeter(ROOT)
const rowOf = (family: string) => {
  const found = meter.rows.find((row) => row.family === family)
  if (found === undefined) throw new Error(`no row for ${family}`)
  return found
}

describe("the context meter", () => {
  test("lists every family a root runs on once for each of its harnesses, and the budget the tests use", () => {
    // No root runs on Claude 5.5: the plugin builds its root from 5.6, which inherits from it.
    expect([...new Set(meter.rows.map(({ family }) => family))].toSorted()).toEqual(
      FAMILIES.filter((family) => family !== "claude-5.5").toSorted(),
    )
    const pairs = meter.rows.map(({ family, harness }) => `${family} on ${harness}`)
    expect(new Set(pairs).size).toBe(pairs.length)
    expect(rowOf("claude-5.6").harness).toBe("claude")
    for (const family of ["kimi-k3.1", "gpt-6", "gpt-6.2"]) expect(rowOf(family).harness).toBe("pi")
    expect(meter.budget).toBe(CONTEXT_BUDGET)
    expect(meter.headroom).toBe(1000)
    for (const row of meter.rows) {
      // Codex and agy inject no status, so their rows keep no headroom, and their limits count bytes.
      const bytes = { codex: CODEX_PROJECT_DOC_BYTES, agy: AGY_READ_BYTES }
      const limit =
        row.harness === "codex" || row.harness === "agy" ? bytes[row.harness] : undefined
      expect(row.budget).toBe(limit ?? CONTEXT_BUDGET)
      expect(row.unit).toBe(limit === undefined ? "characters" : "bytes")
      expect(row.staticLimit).toBe(row.budget - (limit === undefined ? STATUS_HEADROOM : 0))
    }
  })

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

  test("the root text agy is sent to read fits one read", () => {
    const row = rowOf("gemini-4")
    expect(row.harness).toBe("agy")
    expect(row.withinLimit).toBe(true)
  })

  test("the Claude parts without the cloud identity are the bare context of a main thread", () => {
    const row = rowOf("claude-5.6")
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

  test("renders text and JSON that carry the same sizes", () => {
    const text = renderMeterText(meter)
    const json = JSON.parse(renderMeterJson(meter)) as typeof meter
    expect(json).toEqual(JSON.parse(JSON.stringify(meter)))
    const claude = rowOf("claude-5.6")
    expect(text).toContain("claude-5.6 on claude:")
    expect(text).toContain(`  root core: ${claude.parts[0]?.chars.toLocaleString("en-US")}`)
    expect(text).toContain(`static total: ${claude.total.toLocaleString("en-US")} of 8,400`)
    expect(text).toContain("Context budget 9,400 characters")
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
