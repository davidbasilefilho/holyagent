import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { Effect } from "effect"

import {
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
import { CRITERION_IDS } from "./rubrics/web-v1.ts"
import type { Condition, Manifest } from "./schema.ts"
import { aCapture, aManifest, aTuiCapture } from "./testing.ts"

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

const evaluation = (runs: ReadonlyArray<unknown>) => ({
  schemaVersion: 1,
  category: "web",
  rubric: "web-v1",
  evaluator: { kind: "judge", id: "blinded-judge" },
  runs,
})

interface FixtureRun {
  readonly condition: Condition
  /** The type of the run; web when absent. */
  readonly type?: "tui"
  readonly manifest?: Partial<Manifest>
}

const writeRound = async (
  root: string,
  round: string,
  runs: ReadonlyArray<FixtureRun>,
  options: {
    readonly invalid?: string
    readonly scores?: ReadonlyArray<unknown>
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
      json(type === "web" ? aCapture(runId, "pass") : aTuiCapture(runId, "pass")),
    )
  }
  if (options.invalid !== undefined)
    await writeFile(join(root, round, "round.json"), json({ invalid: options.invalid }))
  if (options.scores !== undefined) {
    await mkdir(join(root, round, "judge"), { recursive: true })
    await writeFile(join(root, round, "judge", "scores.json"), json(evaluation(options.scores)))
  }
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
  await writeRound(root, "r4-unjudged", [{ condition: "holyagent" }, { condition: "baseline" }])
  await writeRound(root, "r5-tui", [
    { condition: "holyagent", type: "tui" },
    { condition: "baseline", type: "tui" },
  ])
  await writeRound(root, "r6-single", [{ condition: "holyagent" }])
})

afterAll(() => rm(root, { recursive: true, force: true }))

describe("the tie rule", () => {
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

  test("a round with no judge files reads not judged", async () => {
    const text = await render()
    expect(text).toContain("Judge: not judged (the round has no judge/scores.json).")
    expect(text).toMatch(
      /\| r4-unjudged\s+\| yes\s+\| not recorded\s+\| not recorded\s+\| not recorded\s+\| not judged/,
    )
  })

  test("a terminal round shows the terminal's gates, not the web ones", async () => {
    const text = await render()
    const tui = text.slice(text.indexOf("## r5-tui"), text.indexOf("## r6-single"))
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
      `mise run benchmark -- run --round g-close --holyagent ${"a".repeat(40)} --model opus --effort high --type web --repeats 2`,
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
    expect(repeatAdvice(named("r6-single"))).toBeUndefined()
  })
})

describe("the committed rounds", () => {
  test("benchmark/comparison.md is what the command writes for them", async () => {
    const rounds = await Effect.runPromise(readRounds(ROUNDS_DIRECTORY))
    expect(await readFile(COMPARISON_FILE, "utf8")).toBe(renderComparison(rounds))
  })
})
