import { describe, expect, test } from "bun:test"

import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"

import { Provenance } from "../src/components/provenance.tsx"
import { RunFacts } from "../src/components/round/facts.tsx"
import { RoundOutcome } from "../src/components/round/result.tsx"
import type { RoundRow, RunMetrics, RunRow } from "../src/shared/data.ts"
import { provenanceText } from "../src/shared/provenance.ts"

const metrics = (overrides: Partial<RunMetrics> = {}): RunMetrics => ({
  wakes: 2,
  subagents: { spawned: 15, failed: 0 },
  idle: null,
  wallSeconds: 3840,
  activeSeconds: 1494,
  waitSeconds: 2346,
  parts: 3,
  calls: { root: 133, subagent: 774 },
  denials: 2,
  roles: [
    { role: "holyagent:heavy-writer", agents: 5, calls: 600, costUsd: 6.25 },
    { role: "root", agents: 1, calls: 133, costUsd: 1.5 },
  ],
  ...overrides,
})

const run = (condition: RunRow["condition"], overrides: Partial<RunRow> = {}): RunRow =>
  ({
    condition,
    holyagent: { version: "0.5.1", commit: "e05330150809a074e3c84527184578cd8193cf28" },
    model: "opus",
    effort: "high",
    exit: { status: "completed", detail: null },
    turns: 163,
    tokens: { input: 3800, output: 271_959, cacheCreation: 599_512, cacheRead: 14_675_380 },
    tokenCosts: { input: 0.0152, cacheRead: 2.935076, cacheWrite: 4.796096, output: 5.43918 },
    metrics: metrics(),
    costUsd: 7.75,
    maxCostUsd: 0.066,
    ultraCostUsd: 0.067,
    durationSeconds: 3000,
    render: { source: "playwright", version: "136.0.7103.25", headless: "launched", detail: null },
    ...overrides,
  }) as RunRow

const facts = (runs: Parameters<typeof RunFacts>[0]["runs"]) =>
  renderToStaticMarkup(createElement(RunFacts, { runs }))

/** The text of the cells of the row with `label`, in column order, after its label cell. */
const cells = (html: string, label: string) => {
  const row = html.split("<tr").find((part) => part.includes(`>${label}<`)) ?? ""
  return [...row.matchAll(/<td[^>]*>(.*?)<\/td>/gs)]
    .map((cell) => cell[1]!.replaceAll(/<[^>]+>/g, "").trim())
    .slice(1)
}

describe("the run table of a round", () => {
  const html = facts({
    holyagent: run("holyagent"),
    baseline: run("baseline", {
      holyagent: "none",
      metrics: metrics({ roles: null, parts: 1, denials: 0, waitSeconds: null }),
      render: null,
    }),
  })

  test("shows wall time, active time, waiting, summed turns, calls and denials beside each other", () => {
    expect(cells(html, "Wall time")[0]).toBe("64 min 0 s")
    expect(cells(html, "Main agent active")[0]).toBe("24 min 54 s")
    expect(cells(html, "Waiting for agents")[0]).toBe("39 min 6 s")
    expect(cells(html, "Turns, all resumes")[0]).toBe("163 over 3 parts (the start and 2 resumes)")
    expect(cells(html, "Model calls")[0]).toBe("907 (133 main agent, 774 subagents)")
    expect(cells(html, "Permission denials")[0]).toBe("2")
  })

  test("shows each kind of token with what it costs", () => {
    expect(cells(html, "Input tokens")[0]).toBe("3.8K, $0.02")
    expect(cells(html, "Cache read tokens")[0]).toBe("14.68M, $2.94")
    expect(cells(html, "Cache write tokens")[0]).toBe("599.51K, $4.80")
    expect(cells(html, "Output tokens")[0]).toBe("271.96K, $5.44")
    expect(cells(html, "Cost on Claude Ultra ($200)")[0]).toBe("$0.067 (0.03% of the month)")
    const older = facts({ holyagent: run("holyagent", { tokenCosts: null }), baseline: undefined })
    expect(cells(older, "Output tokens")[0]).toBe("271.96K, cost not recorded")
  })

  test("says what it did not record, and a session of one part has plain turns", () => {
    expect(cells(html, "Waiting for agents")[1]).toBe("not recorded")
    expect(cells(html, "Turns, all resumes")[1]).toBe("163")
    expect(cells(html, "Permission denials")[1]).toBe("none")
    expect(cells(html, "Cost by role")[1]).toBe("not recorded")
    expect(cells(html, "Render browser")[1]).toBe("not recorded")
  })

  test("shows the cost of each role and the render environment", () => {
    expect(cells(html, "Cost by role")[0]).toBe(
      "holyagent:heavy-writer $6.25 (5 agents), main agent $1.50",
    )
    expect(cells(html, "Render browser")[0]).toBe(
      "136.0.7103.25 (playwright), headless launch worked",
    )
    const failed = facts({
      holyagent: run("holyagent", {
        render: { source: "none", version: null, headless: "failed", detail: "no browser" },
      }),
      baseline: undefined,
    })
    expect(cells(failed, "Render browser")[0]).toBe("none, headless launch failed: no browser")
  })

  test("has no Sonnet-builder column unless the round ran the arm, and then names it", () => {
    expect(html).not.toContain("Sonnet builders")
    const withArm = facts({
      holyagent: run("holyagent"),
      baseline: run("baseline", { holyagent: "none" }),
      "holyagent-sonnet": run("holyagent-sonnet", {
        metrics: metrics({
          roles: [{ role: "holyagent:default-writer", agents: 5, calls: 500, costUsd: 2 }],
        }),
      }),
    })
    expect(withArm).toContain("HolyAgent (Sonnet builders)")
    expect(cells(withArm, "Cost by role")[2]).toBe("holyagent:default-writer $2.00 (5 agents)")
  })
})

describe("the provenance line of a round", () => {
  const round = {
    judge: { kind: "judge", id: "blinded-judge" },
    judgeKit: "3f9a1c2aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    origins: [
      { condition: "holyagent", version: "0.5.1", ref: "e05330150809a074e3c84527184578cd8193cf28" },
      {
        condition: "holyagent-sonnet",
        version: "0.5.1",
        ref: "e05330150809a074e3c84527184578cd8193cf28",
      },
      { condition: "baseline", version: null, ref: "d1d1d1d0".repeat(8) },
    ],
  } as Pick<RoundRow, "judge" | "judgeKit" | "origins">

  test("reads judge @ commit / condition and version @ commit, the baseline by its skill's hash", () => {
    expect(provenanceText(round)).toBe(
      "judge @ 3f9a1c2 / HolyAgent 0.5.1 @ e053301 / HolyAgent (Sonnet builders) 0.5.1 @ e053301 / Baseline frontend-design @ d1d1d1d",
    )
  })

  test("says not recorded for a kit or a build that left no commit", () => {
    expect(
      provenanceText({
        judgeKit: null,
        origins: [{ condition: "holyagent", version: "0.5.1", ref: null }],
      }),
    ).toBe("judge @ not recorded / HolyAgent 0.5.1 @ not recorded")
  })

  test("is shown on a judged round's result and left out of a round that was not judged", () => {
    const outcome = (judged: boolean) =>
      renderToStaticMarkup(
        createElement(RoundOutcome, {
          round: {
            ...round,
            judge: judged ? round.judge : null,
            scores: { baseline: 800, holyagent: 700 },
            gates: { baseline: null, holyagent: null },
            holyagent: null,
            type: "web",
            verdict: "baseline",
            verdictSource: "judge",
            margin: 25,
            startedAt: "2026-12-20T10:00:00Z",
          } as unknown as RoundRow,
          humans: [],
        }),
      )
    expect(outcome(true)).toContain("judge @ 3f9a1c2 / HolyAgent 0.5.1 @ e053301")
    expect(outcome(true)).not.toContain('class="t-label font-normal t-num hidden')
    const hidden = renderToStaticMarkup(
      createElement(Provenance, { round: { ...round, judge: null } }),
    )
    expect(hidden).toContain("hidden")
  })
})
