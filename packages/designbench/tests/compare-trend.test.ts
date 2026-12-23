import { describe, expect, test } from "bun:test"

import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"

import { RoundBox } from "../src/components/rounds-table.tsx"
import { Trend } from "../src/components/trend.tsx"
import { contextAnchor } from "../src/components/ui/context.ts"
import { comparisonOf, pickedWords } from "../src/lib/rounds.ts"
import { axisOf, gateChanges, shortRound } from "../src/lib/trend.ts"
import type { RoundRow, RunRow } from "../src/shared/data.ts"

const round = (id: string, startedAt: string, holyagent: number, baseline: number) =>
  ({
    id,
    type: "web",
    startedAt,
    invalid: null,
    verdict: "tie",
    verdictSource: "margin",
    margin: 25,
    judge: null,
    scores: { holyagent, baseline },
    gates: { holyagent: null, baseline: null },
    holyagent: null,
    contentHash: id,
  }) as RoundRow

const web3 = round("2026-12-web-3", "2026-12-16", 775, 766)
const web4 = round("2026-12-web-4", "2026-12-20", 763, 801)

const run = (id: string, condition: RunRow["condition"], lint: "pass" | "fail") =>
  ({
    round: id,
    condition,
    gates: { lint: { status: lint, summary: "", findings: [] }, build: { status: "pass" } },
  }) as unknown as RunRow

describe("the scale of a trend", () => {
  test("zooms to the scores in steps of 100 with room around them", () => {
    expect(axisOf([775, 766, 763, 801])).toEqual({ min: 700, max: 900, ticks: [700, 800, 900] })
  })

  test("never spans less than 200 points, so a small move stays small", () => {
    const axis = axisOf([800, 801])
    expect(axis.max - axis.min).toBe(200)
    expect(axis.min).toBeLessThan(800)
    expect(axis.max).toBeGreaterThan(801)
  })

  test("stays within 0 and 1000 and falls back to the whole scale without scores", () => {
    expect(axisOf([990, 20])).toMatchObject({ min: 0, max: 1000 })
    expect(axisOf([null, null])).toEqual({ min: 0, max: 1000, ticks: [0, 500, 1000] })
  })

  test("labels a round without its year and month", () => {
    expect(shortRound("2026-12-web-4")).toBe("web-4")
  })
})

describe("the compare page's trend", () => {
  const html = renderToStaticMarkup(
    createElement(Trend, {
      rounds: [web3, web4],
      series: [
        { condition: "holyagent", values: [775, 763] },
        { condition: "baseline", values: [766, 801] },
      ],
    }),
  )

  test("writes each condition's score at every round, and the rounds oldest first", () => {
    for (const value of ["775", "763", "766", "801"]) expect(html).toContain(value)
    expect(html.indexOf("web-3")).toBeLessThan(html.indexOf("web-4"))
  })

  test("draws one line per condition in the condition's own color", () => {
    expect(html).toContain('stroke="var(--holyagent)"')
    expect(html).toContain('stroke="var(--baseline)"')
  })

  test("writes the higher score above its point and the lower one below", () => {
    const heightOf = (score: string) =>
      Number(new RegExp(`<text[^>]* y="([\\d.]+)"[^>]*>${score}</text>`).exec(html)?.[1])
    const pointOf = (index: number, condition: string) =>
      Number(
        [...html.matchAll(new RegExp(`<circle[^>]*fill="var\\(--${condition}\\)"[^>]*>`, "g"))][
          index
        ]?.[0].match(/cy="([\d.]+)"/)?.[1],
      )
    expect(heightOf("801")).toBeLessThan(pointOf(1, "baseline"))
    expect(heightOf("763")).toBeGreaterThan(pointOf(1, "holyagent"))
  })

  test("gives a screen reader the same scores as a table", () => {
    expect(html).toContain("<table")
    expect(html).toContain("2026-12-web-3")
  })

  test("leaves out what does not say how the builds moved: no verdict, gap or per-round gates", () => {
    expect(html).not.toContain("Baseline ahead")
    expect(html).not.toContain("margin")
  })
})

describe("the gates a comparison shows", () => {
  const runs = [
    run(web3.id, "holyagent", "fail"),
    run(web4.id, "holyagent", "pass"),
    run(web3.id, "baseline", "pass"),
    run(web4.id, "baseline", "pass"),
  ]

  test("lists only a gate whose result moved, per condition, oldest first", () => {
    expect(gateChanges([web3, web4], runs, ["holyagent", "baseline"])).toEqual([
      { gate: expect.any(String), condition: "holyagent", results: ["fail", "pass"] },
    ])
  })

  test("lists nothing when every gate came out the same", () => {
    expect(gateChanges([web3, web4], runs.slice(2), ["baseline"])).toEqual([])
  })
})

describe("the rounds list's compare bar", () => {
  const rounds = [web3, web4]

  test("says what to do when nothing is picked and what a pick will compare", () => {
    expect(pickedWords([], [])).toContain("Tick a round")
    expect(pickedWords([web4.id], comparisonOf([web4.id], rounds))).toBe(
      "2026-12-web-4 against 2026-12-web-3, the round before it.",
    )
    expect(pickedWords([web3.id], comparisonOf([web3.id], rounds))).toBe(
      "2026-12-web-3 has no earlier round to compare with.",
    )
    expect(pickedWords(["a", "b"], rounds)).toBe("2 rounds, oldest first.")
  })

  test("a picked round's box is checked", () => {
    const box = (picked: boolean) =>
      renderToStaticMarkup(createElement(RoundBox, { round: web4.id, picked, onChange: () => {} }))
    expect(box(true)).toContain('aria-label="Pick 2026-12-web-4 to compare"')
    expect(box(true)).toContain('aria-checked="true"')
    expect(box(false)).not.toContain('aria-checked="true"')
  })

  test("the box's target is the whole row, so a click on the row ticks it", () => {
    const html = renderToStaticMarkup(
      createElement(RoundBox, { round: web4.id, picked: false, onChange: () => {} }),
    )
    expect(html).toMatch(/role="checkbox"[^>]*data-stretch=""/)
    expect(html).toMatch(/role="checkbox"[^>]*class="[^"]*after:absolute after:inset-0/)
  })
})

// Bun has no DOM; an anchor reads its point as a DOMRect.
globalThis.DOMRect ??= class {
  constructor(
    readonly x = 0,
    readonly y = 0,
    readonly width = 0,
    readonly height = 0,
  ) {}
} as unknown as typeof DOMRect

describe("a right-click on an item with a dropdown", () => {
  test("opens it at the pointer", () => {
    const anchor = contextAnchor({ button: 2, clientX: 140, clientY: 36 })
    const box = anchor?.getBoundingClientRect()
    expect([box?.x, box?.y, box?.width, box?.height]).toEqual([140, 36, 0, 0])
  })

  test("opens it from its trigger when the context-menu key made the event", () => {
    expect(contextAnchor({ button: 0, clientX: 0, clientY: 0 })).toBeUndefined()
  })
})
