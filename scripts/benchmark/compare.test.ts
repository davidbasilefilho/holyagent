import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { Effect } from "effect"

import {
  byRoundName,
  compareCommand,
  COMPARISON_FILE,
  describeRepeat,
  judgeOutcome,
  readRound,
  readRounds,
  renderComparison,
  repeatAdvice,
  ROUNDS_DIRECTORY,
} from "./compare.ts"
import type { SessionMetrics } from "./metrics.ts"
import { CRITERION_IDS } from "./rubrics/web-v1.ts"
import type { AccessibilityScan, Condition, Manifest, RunTelemetry } from "./schema.ts"
import { aCapture, aManifest, aMetrics, aScan, aTuiCapture, aViolation } from "./testing.ts"

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`

/** One run's scores: every criterion of vision `n` scores `visions[n - 1]`. */
const scoresOf = (runId: string, visions: ReadonlyArray<number>) => ({
  runId,
  visions: visions.map((score, index) => ({
    vision: index + 1,
    criteria: Object.fromEntries(CRITERION_IDS.map((id) => [id, { score, note: "seen" }])),
    elementNotes: [],
  })),
})

const evaluation = (runs: ReadonlyArray<unknown>, extra: Record<string, unknown> = {}) => ({
  schemaVersion: 1,
  category: "web",
  rubric: "web-v1",
  evaluator: { kind: "judge", id: "blinded-judge" },
  runs,
  ...extra,
})

const telemetryOf = (condition: Condition): RunTelemetry => ({
  schemaVersion: 1,
  runId: `${condition}-web-r1`,
  condition,
  build: null,
  sessionStartedAt: "2026-12-14T10:00:00Z",
  stream: {
    costUsd: 3.2,
    tokens: { input: 1, output: 2, cacheCreation: 3, cacheRead: 4 },
    models: {},
    turns: 30,
    wakes: 0,
    durationMs: 1000,
    apiMs: 800,
    subagents: { spawned: 0, completed: 0, failed: 0, stopped: 0, unfinished: 0 },
    permissionDenials: 0,
  },
  holyagent:
    condition === "baseline"
      ? { status: "none", reason: "baseline" }
      : {
          status: "recorded",
          records: 12,
          total: { count: 12, failures: 2, totalMs: 4000, p50Ms: 20, p95Ms: 300 },
          commands: {},
          hooks: {},
          failuresByError: { InvalidDraft: 2 },
        },
  iterations: [],
})

interface FixtureRun {
  readonly condition: Condition
  /** The type of the run; web when absent. */
  readonly type?: "tui"
  readonly manifest?: Partial<Manifest>
  /** True for the metrics of an older session; an object adds to them what a later one measures. */
  readonly metrics?: boolean | Partial<SessionMetrics>
  readonly telemetry?: boolean
  /** The axe scans the run's capture report stores; none when absent. */
  readonly scans?: ReadonlyArray<AccessibilityScan>
}

const writeRound = async (
  root: string,
  round: string,
  runs: ReadonlyArray<FixtureRun>,
  options: {
    readonly invalid?: string
    readonly scores?: ReadonlyArray<unknown>
    readonly report?: string
    readonly blinding?: Record<string, string>
  } = {},
) => {
  for (const run of runs) {
    const type = run.type ?? "web"
    const runId = `${run.condition}-${type}-r1`
    const dir = join(root, round, run.condition)
    await mkdir(dir, { recursive: true })
    const base = aManifest(run.condition)
    await writeFile(
      join(dir, "manifest.json"),
      json(
        aManifest(run.condition, {
          round,
          runId,
          ...(type === "web"
            ? {}
            : {
                cell: {
                  ...base.cell,
                  type,
                  promptVersion: "tide-tui-v1",
                  starterVersion: "tui-v1",
                },
              }),
          ...run.manifest,
        }),
      ),
    )
    await writeFile(
      join(dir, "capture.json"),
      json(
        type === "web"
          ? {
              ...aCapture(runId, "pass"),
              ...(run.scans === undefined ? {} : { accessibility: run.scans }),
            }
          : aTuiCapture(runId, "pass"),
      ),
    )
    if (run.metrics !== undefined && run.metrics !== false)
      await writeFile(
        join(dir, "metrics.json"),
        json({
          schemaVersion: 1,
          runId,
          ...aMetrics(run.metrics === true ? {} : run.metrics),
        }),
      )
    if (run.telemetry === true)
      await writeFile(join(dir, "telemetry.json"), json(telemetryOf(run.condition)))
  }
  if (options.invalid !== undefined)
    await writeFile(join(root, round, "round.json"), json({ invalid: options.invalid }))
  if (options.scores !== undefined) {
    await mkdir(join(root, round, "judge"), { recursive: true })
    await writeFile(
      join(root, round, "judge", "scores.json"),
      json(
        evaluation(
          options.scores,
          options.blinding === undefined ? {} : { blinding: options.blinding },
        ),
      ),
    )
    if (options.report !== undefined)
      await writeFile(join(root, round, "judge", "report.md"), options.report)
  }
}

/** What a session measures since the metrics tell wall time, waiting, calls and parts. */
const measured: Partial<SessionMetrics> = {
  wallMs: 3_840_000,
  rootActiveMs: 1_494_000,
  waitMs: 2_346_000,
  calls: { root: 133, subagent: 774 },
  models: {
    "claude-opus-5-5": {
      input: 1,
      output: 2,
      cacheCreation: 10,
      cacheRead: 4,
      costUsd: 3.2,
      cacheCreation5m: 4,
      cacheCreation1h: 6,
      thinking: 1,
    },
  },
  subagents: {
    spawned: 15,
    completed: 15,
    failed: 0,
    stopped: 0,
    unfinished: 0,
    byType: {},
    resumed: 2,
    resumeFailed: 1,
  },
  parts: [
    { turns: 80, rootActiveMs: 670_000, waitMs: 120_000, calls: 90, costUsd: 1 },
    { turns: 3, rootActiveMs: 28_000, waitMs: null, calls: 1, costUsd: 0.5 },
  ],
  pricing: { streamUsd: 2, outputNotInStreamUsd: 1.2 },
}

let root = ""

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "benchmark-compare-"))
  await writeRound(root, "r1-invalid", [{ condition: "holyagent" }, { condition: "baseline" }], {
    invalid: "background agents were stopped before the visions were built",
    scores: [
      scoresOf("holyagent-web-r1", [0, 0, 0, 0, 0]),
      scoresOf("baseline-web-r1", [0, 0, 0, 0, 0]),
    ],
  })
  await writeRound(
    root,
    "r2-timeout",
    [
      {
        condition: "holyagent",
        manifest: {
          exit: { status: "timed-out", code: null, detail: "the session passed its time limit" },
          startedAt: "2026-12-14T10:00:00Z",
          endedAt: "2026-12-14T10:50:02Z",
        },
      },
      { condition: "baseline", manifest: { costUsd: null } },
    ],
    {
      scores: [
        scoresOf("holyagent-web-r1", [800, 800, 800, 800, 0]),
        scoresOf("baseline-web-r1", [800, 800, 800, 800, 800]),
      ],
      blinding: { A: "holyagent-web-r1", B: "baseline-web-r1" },
      report: "result: Verdict B. The baseline ships five visions.\n",
    },
  )
  await writeRound(
    root,
    "r3-tie",
    [
      { condition: "holyagent", metrics: true, telemetry: true },
      { condition: "baseline", metrics: true, telemetry: true },
    ],
    {
      scores: [
        scoresOf("holyagent-web-r1", [780, 780, 780, 780, 780]),
        scoresOf("baseline-web-r1", [770, 770, 770, 770, 770]),
      ],
      report:
        "Verdict tie: the builds score 780 and 770, a gap of 10 under the 25-point margin I use.\n",
    },
  )
  await writeRound(root, "r7-measured", [{ condition: "holyagent", metrics: measured }])
  await writeRound(root, "r4-unjudged", [{ condition: "holyagent" }, { condition: "baseline" }])
  await writeRound(root, "r5-tui", [
    { condition: "holyagent", type: "tui" },
    { condition: "baseline", type: "tui" },
  ])
  await writeRound(root, "r6-scans", [
    {
      condition: "holyagent",
      scans: [
        aScan(1, 375, [aViolation("target-size", "serious", 4), aViolation("region", "moderate")]),
        aScan(1, 1280),
        aScan(2, 1280, [aViolation("image-alt", "critical")], "interacted"),
      ],
    },
    { condition: "baseline", scans: [aScan(1, 375), aScan(1, 1280)] },
  ])
})

afterAll(() => rm(root, { recursive: true, force: true }))

describe("the tie rule", () => {
  test("a gap within the judge's margin is a tie, whichever side leads", () => {
    expect(judgeOutcome(775.3, 766, 25)).toMatchObject({ kind: "tie", margin: 25 })
    expect(judgeOutcome(766, 775.3, 25)).toMatchObject({ kind: "tie" })
  })

  test("a gap equal to the margin is a tie and a larger one is not", () => {
    expect(judgeOutcome(800, 775, 25).kind).toBe("tie")
    expect(judgeOutcome(800.5, 775, 25)).toMatchObject({ kind: "ahead", leader: "holyagent" })
    expect(judgeOutcome(700, 800, 25)).toMatchObject({
      kind: "ahead",
      leader: "baseline",
      gap: 100,
    })
  })

  test("with no recorded margin nothing is called a tie", () => {
    expect(judgeOutcome(775, 774, undefined)).toMatchObject({
      kind: "ahead",
      leader: "holyagent",
      margin: undefined,
    })
    expect(judgeOutcome(775, 775, undefined).kind).toBe("equal")
  })
})

describe("the comparison of fixture rounds", () => {
  const render = () => Effect.runPromise(readRounds(root)).then(renderComparison)

  test("an invalid round is marked invalid with its reason and is not compared", async () => {
    const text = await render()
    expect(text).toContain("## r1-invalid (INVALID)")
    expect(text).toContain("Invalid: background agents were stopped before the visions were built")
    expect(text).toMatch(/\| r1-invalid\s+\| no\s+\|.*invalid, not compared/)
  })

  test("a tool one run lacked is said beside the result, and an unrecorded access is not taken as equal", async () => {
    const out = await mkdtemp(join(tmpdir(), "compare-access-"))
    const reached = (tools: ReadonlyArray<string>, sandbox = true) => ({
      loaded: {
        skills: [],
        plugins: [],
        agents: [],
        access: { tools, mcpServers: [], permissionMode: "dontAsk", sandbox },
      },
    })
    try {
      await writeRound(out, "a1", [
        { condition: "holyagent", manifest: reached(["Read"]) },
        { condition: "baseline", manifest: reached(["Read", "Bash"], false) },
      ])
      await writeRound(out, "a2", [
        { condition: "holyagent", manifest: reached(["Read"]) },
        { condition: "baseline" },
      ])
      await writeRound(out, "a3", [
        { condition: "holyagent", manifest: reached(["Read"]) },
        { condition: "baseline", manifest: reached(["Read"]) },
      ])
      const text = renderComparison(await Effect.runPromise(readRounds(out)))
      expect(text).toMatch(
        /Unequal access: HolyAgent.* had no tool Bash, which the other runs had\./,
      )
      expect(text).toContain("Unequal access: the sandbox differed")
      expect(text).toMatch(/Access not recorded for baseline.*, so equal access is unproven\./i)
      expect(text.match(/Unequal access/g)).toHaveLength(2)
    } finally {
      await rm(out, { recursive: true, force: true })
    }
  })

  test("a timed-out run and its unbuilt vision are stated, and the baseline leads without a margin", async () => {
    const text = await render()
    expect(text).toContain(
      "HolyAgent timed out: the session was stopped by its time limit after 50 min 2 s of wall time (the manifest does not record the limit).",
    )
    expect(text).toContain(
      "HolyAgent has 4 of 5 visions built: vision 5 scored 0 on every criterion",
    )
    expect(text).toContain("baseline ahead by 160.0 (the judge's margin is not recorded)")
    expect(text).toContain("Verdict stated in the judge's report: baseline.")
  })

  test("a gap within the margin the judge's report names reads as a tie", async () => {
    const text = await render()
    expect(text).toContain("Judge's margin: 25 points")
    expect(text).toContain("tie: gap 10.0 is within the judge's margin of 25")
    expect(text).toContain("Verdict stated in the judge's report: tie.")
  })

  test("values a round does not record read not recorded, and token scope follows metrics.json", async () => {
    const text = await render()
    const timeout = text.slice(text.indexOf("## r2-timeout"), text.indexOf("## r3-tie"))
    expect(timeout).toMatch(/\| Cost\s+\| \$1\.50\s+\| not recorded\s+\|/)
    expect(timeout).toMatch(/\| Subagents\s+\| not recorded\s+\| not recorded\s+\|/)
    expect(timeout).toMatch(/\| Token scope\s+\| main thread only\s+\| main thread only\s+\|/)
    const tie = text.slice(text.indexOf("## r3-tie"), text.indexOf("## r4-unjudged"))
    expect(tie).toMatch(/\| Token scope\s+\| every model of the session, subagents included/)
    expect(tie).toMatch(/\| Subagents\s+\| 0 spawned, 0 completed/)
  })

  test("a run measured with wall time, waits, calls and cache lifetimes shows each, and an older round has no such rows", async () => {
    const text = await render()
    const later = text.slice(text.indexOf("## r7-measured"))
    expect(later).toMatch(/\| Main agent active time\s+\| 24 min 54 s\s+\|/)
    expect(later).toMatch(/\| Main agent waiting for agents\s+\| 39 min 6 s\s+\|/)
    expect(later).toMatch(
      /\| Waits, by part\s+\| 1 wait\(s\), 2 min 0 s in total, 2 min 0 s longest\s+\|/,
    )
    expect(later).toMatch(/\| Model calls\s+\| 907 \(133 main agent, 774 subagents\)\s+\|/)
    expect(later).toMatch(
      /\| Subagents\s+\| 15 spawned, 2 resumed, 1 refused resumes, 15 completed/,
    )
    expect(later).toMatch(/\| Cache writes by lifetime\s+\| 4 for 5 minutes, 6 for 1 hour\s+\|/)
    expect(later).toMatch(/\| Thinking tokens\s+\| 1\s+\|/)
    expect(later).toMatch(
      /\| Cost priced from messages\s+\| \$3\.20 \(\$2\.00 in the stream, \$1\.20 of subagent output it lacks\)\s+\|/,
    )
    const older = text.slice(text.indexOf("## r3-tie"), text.indexOf("## r4-unjudged"))
    for (const label of ["Main agent waiting for agents", "Waits, by part", "Model calls"])
      expect(older).not.toContain(label)
  })

  test("a run with per-role spend and a render environment shows both rows, and other rounds have neither", async () => {
    const dir = await mkdtemp(join(tmpdir(), "benchmark-roles-"))
    try {
      await writeRound(dir, "m-roles", [
        {
          condition: "holyagent",
          metrics: {
            roles: {
              root: {
                agents: 1,
                calls: 10,
                input: 1,
                cacheCreation5m: 0,
                cacheCreation1h: 0,
                cacheRead: 0,
                output: 2,
                costUsd: 1.5,
              },
              "holyagent:heavy-writer": {
                agents: 5,
                calls: 90,
                input: 1,
                cacheCreation5m: 0,
                cacheCreation1h: 0,
                cacheRead: 0,
                output: 9,
                costUsd: 4,
              },
            },
          },
          manifest: {
            render: {
              source: "playwright",
              executable: null,
              version: "136.0.7103.25",
              headless: "launched",
            },
          },
        },
        {
          condition: "baseline",
          manifest: {
            render: {
              source: "none",
              executable: null,
              version: null,
              headless: "failed",
              detail: "no browser",
            },
          },
        },
      ])
      const text = renderComparison(await Effect.runPromise(readRounds(dir)))
      expect(text).toMatch(
        /\| Cost by role\s+\| holyagent:heavy-writer \$4\.00, root \$1\.50\s+\| not recorded/,
      )
      expect(text).toMatch(
        /\| Render browser\s+\| 136\.0\.7103\.25 \(playwright\), headless launch succeeded\s+\| none, headless launch failed: no browser/,
      )
      const older = (await render()).slice(0, (await render()).indexOf("## r7-measured"))
      expect(older).not.toContain("Cost by role")
      expect(older).not.toContain("Render browser")
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  test("the telemetry aggregates show for HolyAgent and read none for the baseline", async () => {
    const text = await render()
    const tie = text.slice(text.indexOf("## r3-tie"), text.indexOf("## r4-unjudged"))
    expect(tie).toMatch(
      /\| HolyAgent records\s+\| 12 records, 2 failed, 4 s in total, p95 300 ms\s+\| none \(no HolyAgent loaded\)/,
    )
    expect(tie).toMatch(/\| HolyAgent failures by error\s+\| InvalidDraft 2\s+\|/)
  })

  test("a round with no judge files reads not judged", async () => {
    const text = await render()
    expect(text).toContain("Judge: not judged (the round has no judge/scores.json).")
    expect(text).toMatch(
      /\| r4-unjudged\s+\| yes\s+\| not recorded\s+\| not recorded\s+\| not recorded\s+\| not judged/,
    )
  })

  test("a terminal round shows the terminal's gates, not the web ones", async () => {
    const text = await render()
    const tui = text.slice(text.indexOf("## r5-tui"), text.indexOf("## r6-scans"))
    for (const label of [
      "Build",
      "Type check",
      "Lint",
      "No crash or uncaught error",
      "No garbage in a frame",
      "Five visions present, distinct",
    ])
      expect(tui).toMatch(new RegExp(`\\| Gate: ${label}\\s+\\| pass\\s+\\| pass\\s+\\|`))
    expect(tui).not.toMatch(/\| Gate: .*not recorded/)
    expect(tui).not.toContain("No console errors")
    expect(tui).not.toContain("axe")
    // The web rounds keep their six gates.
    const web = text.slice(text.indexOf("## r3-tie"), text.indexOf("## r4-unjudged"))
    expect(web).toMatch(/\| Gate: No console errors\s+\| pass/)
    expect(web).toMatch(/\| Gate: No serious axe violation\s+\| pass/)
  })

  test("a round whose runs stored axe scans counts the findings per condition, and an earlier round has no such row", async () => {
    const text = await render()
    const scanned = text.slice(text.indexOf("## r6-scans"))
    expect(scanned).toMatch(
      /\| Accessibility findings\s+\| 3 in 3 scans \(2 serious or critical, 1 touch-target\)\s+\| 0 in 2 scans \(0 serious or critical, 0 touch-target\)\s+\|/,
    )
    expect(text.slice(0, text.indexOf("## r6-scans"))).not.toContain("Accessibility findings")
  })

  test("a damaged record fails the read instead of showing a wrong number", async () => {
    const broken = await mkdtemp(join(tmpdir(), "benchmark-compare-broken-"))
    try {
      await writeRound(broken, "r1", [{ condition: "holyagent" }])
      await writeFile(join(broken, "r1", "holyagent", "manifest.json"), json({ schemaVersion: 1 }))
      await expect(Effect.runPromise(readRounds(broken))).rejects.toThrow()
    } finally {
      await rm(broken, { recursive: true, force: true })
    }
  })

  test("the compare command writes the file and a rerun replaces it", async () => {
    const out = join(root, "comparison.md")
    await Effect.runPromise(compareCommand(["--rounds", root, "--to", out]))
    const first = await readFile(out, "utf8")
    await Effect.runPromise(compareCommand(["--rounds", root, "--to", out]))
    expect(await readFile(out, "utf8")).toBe(first)
    expect(first.startsWith("# Benchmark comparison\n")).toBe(true)
  })
})

describe("the repeat rule", () => {
  /** A round of two or three judged conditions, each scoring `scores[condition]` on every vision. */
  const judged = async (
    name: string,
    scores: Partial<Record<Condition, number>>,
    options: { readonly repeat?: number; readonly extra?: Record<string, unknown> } = {},
  ) => {
    const conditions = Object.keys(scores) as Array<Condition>
    const base = aManifest("holyagent")
    await writeRound(
      root,
      name,
      conditions.map((condition) => ({
        condition,
        ...(options.repeat === undefined
          ? {}
          : { manifest: { cell: { ...aManifest(condition).cell, repeat: options.repeat } } }),
      })),
      {
        scores: conditions.map((condition) =>
          scoresOf(
            `${condition}-web-r1`,
            [1, 2, 3, 4, 5].map(() => scores[condition]!),
          ),
        ),
      },
    )
    expect(base.cell.holyagent).not.toBe("none")
    return Effect.runPromise(readRound(root, name))
  }

  test("calls for a second run when the judged conditions are under 50 points apart, with the command", async () => {
    const advice = repeatAdvice(await judged("g-close", { holyagent: 780, baseline: 770 }))
    expect(advice).toMatchObject({ needed: true, repeats: 1, closest: { gap: 10 } })
    expect(advice?.command).toBe(
      `bun scripts/benchmark/main.ts run --round g-close --holyagent ${"a".repeat(40)} --model opus --effort high --type web --repeats 2`,
    )
    expect(describeRepeat(advice!)).toContain("under 50: run a second repeat of each condition")
    expect(describeRepeat(advice!)).toContain("--repeats 2")
  })

  test("stands on one run at a gap of 50 or more, and the boundary is exactly 50", async () => {
    const at = repeatAdvice(await judged("g-at", { holyagent: 800, baseline: 750 }))
    expect(at).toMatchObject({ needed: false, command: undefined, closest: { gap: 50 } })
    expect(describeRepeat(at!)).toContain("one run of each condition stands")
    const under = repeatAdvice(await judged("g-under", { holyagent: 799, baseline: 750 }))
    expect(under?.needed).toBe(true)
  })

  test("asks for nothing once a second repeat is recorded", async () => {
    const advice = repeatAdvice(
      await judged("g-done", { holyagent: 780, baseline: 770 }, { repeat: 2 }),
    )
    expect(advice).toMatchObject({ needed: false, repeats: 2 })
    expect(describeRepeat(advice!)).toContain("2 repeats are recorded")
  })

  test("reads the closest pair among three conditions and keeps the arm in the command", async () => {
    const advice = repeatAdvice(
      await judged("g-arm", { holyagent: 900, baseline: 700, "holyagent-sonnet": 880 }),
    )
    expect(advice?.closest).toMatchObject({ a: "holyagent", b: "holyagent-sonnet", gap: 20 })
    expect(advice?.needed).toBe(true)
    expect(advice?.command?.endsWith("--repeats 2 --sonnet-builders")).toBe(true)
  })

  test("says nothing of an invalid round, an unjudged one or one with a single condition", async () => {
    const rounds = await Effect.runPromise(readRounds(root))
    const named = (name: string) => rounds.find((round) => round.round === name)!
    expect(repeatAdvice(named("r1-invalid"))).toBeUndefined()
    expect(repeatAdvice(named("r4-unjudged"))).toBeUndefined()
    expect(repeatAdvice(named("r7-measured"))).toBeUndefined()
  })
})

describe("the Sonnet-builder arm in the comparison", () => {
  test("adds its own column and judge line only for a round that ran it, with its gaps", async () => {
    const arm = await mkdtemp(join(tmpdir(), "benchmark-arm-"))
    try {
      await writeRound(
        arm,
        "a-arm",
        [{ condition: "holyagent" }, { condition: "baseline" }, { condition: "holyagent-sonnet" }],
        {
          scores: [
            scoresOf("holyagent-web-r1", [900, 900, 900, 900, 900]),
            scoresOf("baseline-web-r1", [700, 700, 700, 700, 700]),
            scoresOf("holyagent-sonnet-web-r1", [850, 850, 850, 850, 850]),
          ],
        },
      )
      const text = renderComparison(await Effect.runPromise(readRounds(arm)))
      expect(text).toContain("Sonnet-builder mean")
      expect(text).toContain("850 (-50.0 to HolyAgent, +150.0 to baseline)")
      expect(text).toContain(
        "Judge mean of the Sonnet-builder condition: 850.0, -50.0 to HolyAgent, +150.0 to baseline.",
      )
      const recorded = await Effect.runPromise(readRounds(ROUNDS_DIRECTORY))
      const without = renderComparison(recorded.filter(({ round }) => round !== "2026-12-web-5"))
      expect(without).not.toContain("Sonnet-builder")
    } finally {
      await rm(arm, { recursive: true, force: true })
    }
  })

  test("names the judge kit's commit where the scores carry it, and nothing where they do not", async () => {
    const kit = await mkdtemp(join(tmpdir(), "benchmark-kit-"))
    try {
      await writeRound(kit, "k-kit", [{ condition: "holyagent" }, { condition: "baseline" }], {
        scores: [
          scoresOf("holyagent-web-r1", [800, 800, 800, 800, 800]),
          scoresOf("baseline-web-r1", [700, 700, 700, 700, 700]),
        ],
      })
      const path = join(kit, "k-kit", "judge", "scores.json")
      const stored = JSON.parse(await readFile(path, "utf8"))
      expect(renderComparison(await Effect.runPromise(readRounds(kit)))).not.toContain("Judge kit:")
      await writeFile(
        path,
        json({ ...stored, judgeKit: { commit: "0123456789abcdef".repeat(2) + "01234567" } }),
      )
      expect(renderComparison(await Effect.runPromise(readRounds(kit)))).toContain(
        "Judge kit: commit 0123456.",
      )
    } finally {
      await rm(kit, { recursive: true, force: true })
    }
  })
})

describe("the committed rounds", () => {
  test("benchmark/comparison.md is what the command writes for them", async () => {
    const rounds = await Effect.runPromise(readRounds(ROUNDS_DIRECTORY))
    expect(await readFile(COMPARISON_FILE, "utf8")).toBe(renderComparison(rounds))
  })

  test("round 1 is invalid, round 2 shows the HolyAgent timeout and round 3 is a tie", async () => {
    const text = renderComparison(await Effect.runPromise(readRounds(ROUNDS_DIRECTORY)))
    expect(text).toContain("## 2026-12-web-1 (INVALID)")
    expect(text).toContain("HolyAgent timed out")
    expect(text).toContain("HolyAgent has 4 of 5 visions built: vision 5 scored 0")
    expect(text).toContain("tie: gap 9.3 is within the judge's margin of 25")
  })
})

describe("round order", () => {
  test("a two-digit round sorts after a one-digit one, so the newest is last", () => {
    expect(["2026-12-web-10", "2026-12-web-4", "2026-12-web-9"].toSorted(byRoundName)).toEqual([
      "2026-12-web-4",
      "2026-12-web-9",
      "2026-12-web-10",
    ])
  })
})
