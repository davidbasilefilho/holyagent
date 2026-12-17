import { describe, expect, test } from "bun:test"
import { posix } from "node:path"

import { Effect } from "effect"

import { aggregate } from "../src/telemetry/v2/aggregate.ts"
import { buildSession } from "../src/telemetry/v2/build.ts"
import {
  classifyPath,
  dayFilePath,
  isDerived,
  machineReadmePath,
  monthReadmePath,
  sessionFilePath,
  sessionReadmePath,
} from "../src/telemetry/v2/layout.ts"
import {
  formatCost,
  formatMs,
  renderMachineReadme,
  renderMonthReadme,
  renderRootReadme,
  renderSessionReadme,
} from "../src/telemetry/v2/render.ts"
import type { Session } from "../src/telemetry/v2/session.ts"

const MACHINE = "0123456789ab"
const OTHER = "ba9876543210"

const at = (seconds: number): string =>
  new Date(Date.parse("2026-12-03T08:00:00.000Z") + seconds * 1000).toISOString()

const build = (id: string, machine: string, harness: "claude" | "pi" = "claude"): Session =>
  Effect.runSync(
    buildSession({
      harness,
      hostSessionId: id,
      machine,
      environment: "local",
      os: "darwin",
      versions: { holyagent: "0.5.1" },
      collectedAt: at(5000),
      price: (event) => ({ status: "priced", costMicros: event.tokens.output * 15 }),
      events: [
        { at: at(0), kind: "input", delivery: "idle" },
        {
          at: at(1),
          kind: "request",
          id: "r1",
          model: "claude-opus-5-5",
          tokens: { uncachedInput: 1200, cacheRead: 40000, cacheWrite: 3000, output: 800 },
          cacheWrite1h: 0,
          agent: false,
        },
        { at: at(2), kind: "toolStart", id: "t", tool: "Bash" },
        { at: at(4), kind: "toolEnd", id: "t", error: false },
        { at: at(5), kind: "hook", event: "Stop", durationMs: 120 },
        { at: at(6), kind: "input", delivery: "running" },
        { at: at(20), kind: "stop" },
        { at: at(100), kind: "input", delivery: "idle" },
        {
          at: at(101),
          kind: "request",
          id: "r2",
          model: "claude-opus-5-5",
          tokens: { uncachedInput: 300, cacheRead: 45000, cacheWrite: 0, output: 200 },
          cacheWrite1h: 0,
          agent: false,
        },
        { at: at(103), kind: "stop" },
      ],
    }),
  )

const one = build("session-one", MACHINE)
const two = build("session-two", MACHINE, "pi")
const three = build("session-three", OTHER)
const machineSummary = aggregate([one, two], { scope: "machine" })
const otherSummary = aggregate([three], { scope: "machine" })
const rootSummary = aggregate([one, two, three], { scope: "all" })

const root = renderRootReadme({
  summary: rootSummary,
  machines: [
    { id: MACHINE, label: "work laptop", summary: machineSummary },
    { id: OTHER, label: "[evil](https://example.com/x)", summary: otherSummary },
  ],
})
const machine = renderMachineReadme({
  id: MACHINE,
  label: "work laptop",
  summary: machineSummary,
  sessions: [one, two],
})
const month = renderMonthReadme({ id: MACHINE, month: "2026-12", sessions: [one, two] })
const sessionReadme = renderSessionReadme(one)

/** Every Markdown link target of a README. */
const linksOf = (markdown: string): ReadonlyArray<string> =>
  [...markdown.matchAll(/\]\(([^)]*)\)/g)].map((match) => match[1] ?? "")

describe("layout", () => {
  test("puts a session under its machine and start month as <harness>-<key>", () => {
    expect(sessionFilePath(one)).toBe(`${MACHINE}/sessions/2026-12/claude-${one.key}.json`)
    expect(sessionReadmePath(one)).toBe(`${MACHINE}/sessions/2026-12/claude-${one.key}.md`)
    expect(machineReadmePath(MACHINE)).toBe(`${MACHINE}/README.md`)
    expect(monthReadmePath(MACHINE, "2026-12")).toBe(`${MACHINE}/sessions/2026-12/README.md`)
    expect(dayFilePath(MACHINE, "2026-12-03")).toBe(`${MACHINE}/2026-12-03.jsonl`)
  })

  test("never lets a value climb out of its folder", () => {
    expect(machineReadmePath("../../etc")).toBe("invalid/README.md")
    expect(sessionFilePath({ ...one, key: "../x" })).not.toContain("..")
  })

  test("classifies the paths v2 writes and nothing else", () => {
    expect(classifyPath(sessionFilePath(one))).toEqual({
      kind: "session",
      machine: MACHINE,
      month: "2026-12",
      harness: "claude",
      key: one.key,
    })
    expect(classifyPath("README.md")?.kind).toBe("rootReadme")
    expect(classifyPath(`${MACHINE}/2026-12-03.jsonl`)?.kind).toBe("day")
    expect(classifyPath(`${MACHINE}/sessions/2026-12/README.md`)?.kind).toBe("monthReadme")
    expect(classifyPath(`${MACHINE}/notes.txt`)).toBeUndefined()
    expect(classifyPath(`${MACHINE}/sessions/2026-12/other-0123456789abcdef.json`)).toBeUndefined()
    expect(classifyPath("events/0123456789ab/2026-12-03.jsonl")).toBeUndefined()
    const derived = classifyPath(sessionReadmePath(one))
    expect(derived !== undefined && isDerived(derived)).toBe(true)
  })
})

describe("README rendering", () => {
  test("the root README links each machine's <id>/README.md", () => {
    expect(root).toContain(`[work laptop](${MACHINE}/README.md)`)
    expect(root).toContain(`(${OTHER}/README.md)`)
  })

  test("a hostile label is not shown; the machine id is", () => {
    expect(root).not.toContain("evil")
    expect(root).not.toContain("example.com")
    expect(root).toContain(`[${OTHER}](${OTHER}/README.md)`)
  })

  test("a machine id that is not twelve hex digits is not printed", () => {
    const hostile = "bob's-secret-project"
    const readme = renderMachineReadme({
      id: hostile,
      summary: machineSummary,
      sessions: [one],
    })
    const month = renderMonthReadme({ id: hostile, month: "2026-12", sessions: [one] })
    const rootReadme = renderRootReadme({
      summary: rootSummary,
      machines: [{ id: hostile, label: undefined, summary: machineSummary }],
    })
    for (const text of [readme, month, rootReadme]) {
      expect(text).not.toContain("secret")
      expect(text).toContain("invalid")
    }
  })

  test("tables sort by code point, not by the machine's locale", () => {
    const models = Effect.runSync(
      buildSession({
        harness: "claude",
        hostSessionId: "sorting",
        machine: MACHINE,
        environment: "local",
        os: "darwin",
        versions: { holyagent: "0.5.1" },
        collectedAt: at(5000),
        events: [
          { at: at(0), kind: "input", delivery: "idle" },
          ...["gemini-2@001", "gemini-25"].map((model, index) => ({
            at: at(index + 1),
            kind: "request" as const,
            id: `r${index}`,
            model,
            tokens: { uncachedInput: 1, cacheRead: 0, cacheWrite: 0, output: 1 },
            cacheWrite1h: 0,
            agent: false,
          })),
          { at: at(5), kind: "stop" },
        ],
      }),
    )
    const text = renderMachineReadme({
      id: MACHINE,
      summary: aggregate([models], { scope: "machine" }),
      sessions: [models],
    })
    // "5" (0x35) comes before "@" (0x40); a locale puts the punctuation first.
    expect(text.indexOf("`gemini-25`")).toBeGreaterThan(-1)
    expect(text.indexOf("`gemini-25`")).toBeLessThan(text.indexOf("`gemini-2@001`"))
  })

  test("the machine README links sessions/<YYYY-MM>/<harness>-<key>.md and each month", () => {
    expect(machine).toContain(`](sessions/2026-12/claude-${one.key}.md)`)
    expect(machine).toContain(`](sessions/2026-12/pi-${two.key}.md)`)
    expect(machine).toContain("](sessions/2026-12/README.md)")
    expect(machine).toContain("](../README.md)")
    expect(month).toContain(`](claude-${one.key}.md)`)
    expect(sessionReadme).toContain("](../../README.md)")
  })

  test("every link is relative and lands on a path v2 writes", () => {
    const pages: ReadonlyArray<readonly [string, string]> = [
      ["README.md", root],
      [machineReadmePath(MACHINE), machine],
      [monthReadmePath(MACHINE, "2026-12"), month],
      [sessionReadmePath(one), sessionReadme],
    ]
    for (const [path, markdown] of pages)
      for (const link of linksOf(markdown)) {
        expect(link).not.toMatch(/^[a-z]+:|^\/|[?#]/i)
        const target = posix.normalize(posix.join(posix.dirname(path), link))
        expect(target.startsWith("..")).toBe(false)
        expect(classifyPath(target)).toBeDefined()
      }
  })

  test("shows the per-type token distribution with shares and means per prompt", () => {
    for (const page of [root, machine, sessionReadme]) {
      expect(page).toContain("## Tokens by type")
      expect(page).toContain(
        "| Type | Tokens | Share | Mean per prompt | Mean per first prompt | Mean per follow-up |",
      )
      expect(page).toContain("Token mix:")
      expect(page).toContain("## Mean per prompt")
    }
    // One session: 1,500 uncached input over 2 prompts (the steering message is not a prompt).
    const total = 1200 + 40000 + 3000 + 800 + 300 + 45000 + 200
    expect(sessionReadme).toContain(
      `| Uncached input | 1,500 | ${((1500 / total) * 100).toFixed(1)}% | 750 | 1,200 | 300 |`,
    )
    expect(sessionReadme).toContain("| Steering messages (not prompts) | 1 |")
  })

  test("shows API-equivalent cost and latency with percentiles", () => {
    // 1,000 output tokens at 15 micro-dollars each.
    expect(sessionReadme).toContain(`| API-equivalent cost | ${formatCost(15_000)} |`)
    expect(formatCost(15_000)).toBe("$0.0150")
    expect(formatCost(1_234_560_000)).toBe("$1,234.56")
    expect(sessionReadme).toContain("| Step | Count | Mean | p50 | p95 | Max | Source |")
    expect(sessionReadme).toMatch(
      /\| Whole prompt \| 2 \| 11\.5 s \| ≤ 5\.0 s \| ≤ 30\.0 s \| 20\.0 s \| transcript \|/,
    )
    expect(sessionReadme).toContain("| Tool call | 1 | 2.0 s |")
    expect(sessionReadme).toContain("| First token | not measured by this harness |")
    expect(root).toContain("| First token | not measured |")
    expect(formatMs(90_000)).toBe("1.5 min")
  })

  test("is the same bytes when rendered again and holds no generation time", () => {
    expect(
      renderRootReadme({
        summary: rootSummary,
        machines: [
          { id: OTHER, label: "[evil](https://example.com/x)", summary: otherSummary },
          { id: MACHINE, label: "work laptop", summary: machineSummary },
        ],
      }),
    ).toBe(root)
    expect(renderSessionReadme(one)).toBe(sessionReadme)
    expect(sessionReadme).not.toContain(new Date().toISOString().slice(0, 10))
  })
})
