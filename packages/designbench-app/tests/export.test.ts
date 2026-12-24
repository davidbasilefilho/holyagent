import { describe, expect, test } from "bun:test"
import { cp, mkdir, mkdtemp, readdir, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"

import { Effect } from "effect"

import { buildBundle, writeBundle } from "../scripts/export-data.ts"
import { GROUP_IDS } from "../src/shared/groups.ts"
import { CRITERION_IDS } from "../src/shared/rubric.ts"
import { DEFAULT_MARGIN, readJudgeVerdict, verdictByMargin } from "../src/shared/verdict.ts"
import { FIXTURE_ROUND, writeTerminalRound } from "./fixtures/terminal-round.ts"
import type { Judged } from "./fixtures/terminal-round.ts"

const rounds = resolve(import.meta.dir, "../../../benchmark/rounds")

const walk = async (dir: string): Promise<Array<string>> =>
  (await readdir(dir, { recursive: true, withFileTypes: true }))
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))

describe("the recorded rounds", () => {
  test("become a rounds list with each round's verdict, judge scores and gate summary", async () => {
    const bundle = await Effect.runPromise(buildBundle(rounds))
    expect(bundle.rounds.map((round) => round.id)).toEqual([
      "2026-12-web-21-r2",
      "2026-12-web-21-r1",
      "2026-12-web-20-r2",
      "2026-12-web-20-r1",
      "2026-12-web-19-r2",
      "2026-12-web-19-r1",
      "2026-12-web-18-r2",
      "2026-12-web-18-r1",
      "2026-12-web-17-r2",
      "2026-12-web-17-r1",
      "2026-12-web-16-r2",
      "2026-12-web-16-r1",
      "2026-12-web-15-r2",
      "2026-12-web-15-r1",
      "2026-12-web-14-r2",
      "2026-12-web-14-r1",
      "2026-12-web-13-r2",
      "2026-12-web-13-r1",
      "2026-12-web-12-r2",
      "2026-12-web-12-r1",
      "2026-12-web-11-r2",
      "2026-12-web-11-r1",
      "2026-12-web-10-r2",
      "2026-12-web-10-r1",
      "2026-12-web-9-r2",
      "2026-12-web-9-r1",
      "2026-12-web-8-r2",
      "2026-12-web-8-r1",
      "2026-12-web-7-r2",
      "2026-12-web-7-r1",
      "2026-12-web-6-r2",
      "2026-12-web-6-r1",
      "2026-12-web-5-r2",
      "2026-12-web-5-r1",
      "2026-12-web-4",
      "2026-12-web-3",
      "2026-12-web-2",
      "2026-12-web-1",
    ])
    const [fourth, third, second, first] = bundle.rounds.slice(-4)
    expect(fourth).toMatchObject({
      invalid: null,
      // The judge recorded the baseline ahead: the 38-point gap is past the 25-point margin.
      verdict: "baseline",
      verdictSource: "judge",
      margin: 25,
      judge: { kind: "judge", id: "blinded-judge-2026-12-20" },
      scores: { baseline: 801, holyagent: 763 },
      gates: {
        baseline: { passed: 5, total: 6, failed: ["axe"] },
        holyagent: { passed: 5, total: 6, failed: ["axe"] },
      },
      holyagent: { version: "0.5.1", commit: "e05330150809a074e3c84527184578cd8193cf28" },
    })
    expect(third).toMatchObject({
      invalid: null,
      // The judge recorded a tie: the 9-point gap is under the 25-point margin it names.
      verdict: "tie",
      verdictSource: "judge",
      margin: 25,
      judge: { kind: "judge", id: "blinded-judge-2026-12-16" },
      scores: { baseline: 766, holyagent: 775 },
      gates: {
        baseline: { passed: 5, total: 6, failed: ["axe"] },
        holyagent: { passed: 5, total: 6, failed: ["axe"] },
      },
      holyagent: { version: "0.5.1", commit: "9d43f74599c5b3847f13014546a58dee65d342b0" },
    })
    expect(second).toMatchObject({
      invalid: null,
      // The report's "Verdict A" is the baseline under that round's blinding.
      verdict: "baseline",
      verdictSource: "judge",
      margin: 25,
      judge: { kind: "judge", id: "blinded-judge-2026-12-15" },
      scores: { baseline: 804, holyagent: 644 },
      gates: {
        baseline: { passed: 5, total: 6, failed: ["axe"] },
        holyagent: { passed: 4, total: 6, failed: ["lint", "visions"] },
      },
      holyagent: { version: "0.5.1" },
    })
    expect(first?.verdict).toBe("invalid")
    expect(first?.verdictSource).toBe("none")
    expect(first?.invalid).toContain("background agents")
  })

  test("show a round with repeats as one round for each repeat, with the runs made side by side", async () => {
    const bundle = await Effect.runPromise(buildBundle(rounds))
    const second = bundle.rounds.find((round) => round.id === "2026-12-web-7-r2")
    expect(second).toMatchObject({
      verdict: "holyagent",
      scores: { baseline: 803, holyagent: 863 },
      // The baseline run was reused from web-6, so the round starts with the run it made.
      startedAt: bundle.runs.find((run) => run.id === "2026-12-web-7-r2/holyagent")?.startedAt,
    })
    const runs = bundle.runs.filter((run) => run.round === "2026-12-web-5-r2")
    expect(runs.map((run) => [run.condition, run.runId])).toEqual([
      ["baseline", "baseline-web-r2"],
      ["holyagent", "holyagent-web-r2"],
      ["holyagent-sonnet", "holyagent-sonnet-web-r2"],
    ])
    expect(runs[1]?.captures[0]?.url).toStartWith("/captures/2026-12-web-5-r2/holyagent/")
    expect(bundle.sites).toContainEqual({
      from: "2026-12-web-5/holyagent-web-r2/site",
      base: "/sites/2026-12-web-5-r2/holyagent/",
    })
  })

  test("keep each run's gates, captures at every width and video, and its judge critique", async () => {
    const bundle = await Effect.runPromise(buildBundle(rounds))
    const run = bundle.runs.find((candidate) => candidate.id === "2026-12-web-2/holyagent")
    expect(run?.captures).toHaveLength(15)
    expect(new Set(run?.captures.map((capture) => capture.width))).toEqual(
      new Set([375, 768, 1280]),
    )
    expect(run?.captures[0]?.url).toMatch(
      /^\/captures\/2026-12-web-2\/holyagent\/vision-1-375\.webp$/,
    )
    expect(run?.video).toBe("/captures/2026-12-web-2/holyagent/interaction.webm")
    expect(Object.keys(run?.gates ?? {})).toEqual([
      "build",
      "typecheck",
      "lint",
      "console",
      "axe",
      "visions",
    ])
    expect(run?.visionMeans).toHaveLength(5)
    const scores = bundle.judgeScores.filter(
      (row) => row.round === "2026-12-web-2" && row.condition === "holyagent",
    )
    expect(scores).toHaveLength(75)
    expect(bundle.judgeNotes.filter((row) => row.round === "2026-12-web-2").length).toBeGreaterThan(
      10,
    )
    expect(new Set(bundle.judgeNotes.map((row) => row.id)).size).toBe(bundle.judgeNotes.length)
  })

  test("never include a run's built site or generated source", async () => {
    const bundle = await Effect.runPromise(buildBundle(rounds))
    expect(bundle.files.length).toBeGreaterThan(40)
    for (const [from] of bundle.files) {
      expect(from).not.toContain("/site/")
      expect(from).not.toContain("/source/")
    }
  })

  test("are written as static assets next to the captures they name", async () => {
    const publicDir = await mkdtemp(join(tmpdir(), "designbench-export-"))
    try {
      const bundle = await Effect.runPromise(buildBundle(rounds))
      await Effect.runPromise(writeBundle(bundle, rounds, publicDir))
      const written = (await walk(publicDir)).map((path) => path.slice(publicDir.length + 1))
      expect(written).toContain("data/rounds.json")
      expect(written).toContain("data/runs.json")
      expect(written).toContain("captures/2026-12-web-2/baseline/vision-3-768.webp")
      expect(written.some((path) => path.includes("/site/") || path.includes("/source/"))).toBe(
        false,
      )
      const list = (await Bun.file(join(publicDir, "data/rounds.json")).json()) as Array<{
        id: string
      }>
      expect(list.map((round) => round.id)).toEqual([
        "2026-12-web-21-r2",
        "2026-12-web-21-r1",
        "2026-12-web-20-r2",
        "2026-12-web-20-r1",
        "2026-12-web-19-r2",
        "2026-12-web-19-r1",
        "2026-12-web-18-r2",
        "2026-12-web-18-r1",
        "2026-12-web-17-r2",
        "2026-12-web-17-r1",
        "2026-12-web-16-r2",
        "2026-12-web-16-r1",
        "2026-12-web-15-r2",
        "2026-12-web-15-r1",
        "2026-12-web-14-r2",
        "2026-12-web-14-r1",
        "2026-12-web-13-r2",
        "2026-12-web-13-r1",
        "2026-12-web-12-r2",
        "2026-12-web-12-r1",
        "2026-12-web-11-r2",
        "2026-12-web-11-r1",
        "2026-12-web-10-r2",
        "2026-12-web-10-r1",
        "2026-12-web-9-r2",
        "2026-12-web-9-r1",
        "2026-12-web-8-r2",
        "2026-12-web-8-r1",
        "2026-12-web-7-r2",
        "2026-12-web-7-r1",
        "2026-12-web-6-r2",
        "2026-12-web-6-r1",
        "2026-12-web-5-r2",
        "2026-12-web-5-r1",
        "2026-12-web-4",
        "2026-12-web-3",
        "2026-12-web-2",
        "2026-12-web-1",
      ])
    } finally {
      await rm(publicDir, { recursive: true, force: true })
    }
  })
})

describe("what a run records of its session and its provenance", () => {
  const FILES = ["manifest.json", "capture.json", "metrics.json"]
  const KIT = "0123456789abcdef0123456789abcdef01234567"

  /** The runs and judge files of a recorded round, copied to a folder the test may change. */
  const withCopy = async <A>(use: (folder: string, round: string) => Promise<A>) => {
    const folder = await mkdtemp(join(tmpdir(), "designbench-provenance-"))
    const round = "2026-12-web-4"
    try {
      for (const condition of ["baseline", "holyagent"])
        for (const file of FILES) {
          await mkdir(join(folder, round, condition), { recursive: true })
          await cp(join(rounds, round, condition, file), join(folder, round, condition, file))
        }
      await mkdir(join(folder, round, "judge"), { recursive: true })
      for (const file of ["scores.json", "report.md"])
        await cp(join(rounds, round, "judge", file), join(folder, round, "judge", file))
      return await use(folder, round)
    } finally {
      await rm(folder, { recursive: true, force: true })
    }
  }

  const edit = async (path: string, change: (value: Record<string, unknown>) => void) => {
    const value = (await Bun.file(path).json()) as Record<string, unknown>
    change(value)
    await Bun.write(path, JSON.stringify(value))
  }

  test("a run shows its wall time, summed turns, waits, calls and cost by role, denials and render environment", () =>
    withCopy(async (folder, round) => {
      await edit(join(folder, round, "holyagent/metrics.json"), (metrics) => {
        metrics["roles"] = {
          root: {
            agents: 1,
            calls: 133,
            input: 1,
            cacheCreation5m: 0,
            cacheCreation1h: 0,
            cacheRead: 0,
            output: 2,
            costUsd: 1.5,
          },
          "holyagent:heavy-writer": {
            agents: 5,
            calls: 600,
            input: 1,
            cacheCreation5m: 0,
            cacheCreation1h: 0,
            cacheRead: 0,
            output: 9,
            costUsd: 6.25,
          },
        }
        metrics["permissionDenials"] = { total: 3, byTool: { Write: 3 } }
      })
      await edit(join(folder, round, "holyagent/manifest.json"), (manifest) => {
        manifest["render"] = {
          source: "playwright",
          executable: "~/.cache/ms-playwright/chromium/chrome",
          version: "136.0.7103.25",
          headless: "launched",
        }
      })
      const bundle = await Effect.runPromise(buildBundle(folder))
      const run = bundle.runs.find((candidate) => candidate.condition === "holyagent")
      const recorded = (await Bun.file(join(folder, round, "holyagent/metrics.json")).json()) as {
        wallMs: number
        rootActiveMs: number
        waitMs: number
        parts: Array<unknown>
        calls: { root: number; subagent: number }
        turns: number
      }
      expect(run?.metrics).toMatchObject({
        wallSeconds: Math.round(recorded.wallMs / 1000),
        activeSeconds: Math.round(recorded.rootActiveMs / 1000),
        waitSeconds: Math.round(recorded.waitMs / 1000),
        parts: recorded.parts.length,
        calls: recorded.calls,
        denials: 3,
        roles: [
          { role: "holyagent:heavy-writer", agents: 5, calls: 600, costUsd: 6.25 },
          { role: "root", agents: 1, calls: 133, costUsd: 1.5 },
        ],
      })
      expect(run?.turns).toBe(recorded.turns)
      expect(run?.render).toEqual({
        source: "playwright",
        version: "136.0.7103.25",
        headless: "launched",
        detail: null,
      })
      // The baseline's session was measured too, but recorded no roles or render environment.
      const baseline = bundle.runs.find((candidate) => candidate.condition === "baseline")
      expect(baseline?.metrics?.roles).toBeNull()
      expect(baseline?.render).toBeNull()
    }))

  test("a Sonnet-builder run is a run of its own, and the round's scores and verdict stay between the two conditions", () =>
    withCopy(async (folder, round) => {
      const before = (await Effect.runPromise(buildBundle(folder))).rounds[0]
      await mkdir(join(folder, round, "holyagent-sonnet"), { recursive: true })
      for (const file of FILES)
        await cp(
          join(folder, round, "holyagent", file),
          join(folder, round, "holyagent-sonnet", file),
        )
      await edit(join(folder, round, "holyagent-sonnet/manifest.json"), (manifest) => {
        manifest["condition"] = "holyagent-sonnet"
        manifest["runId"] = "holyagent-sonnet-web-r1"
      })
      const bundle = await Effect.runPromise(buildBundle(folder))
      expect(bundle.runs.map((run) => run.condition).toSorted()).toEqual([
        "baseline",
        "holyagent",
        "holyagent-sonnet",
      ])
      const arm = bundle.runs.find((run) => run.condition === "holyagent-sonnet")
      expect(arm).toMatchObject({ id: `${round}/holyagent-sonnet`, judgeMean: null })
      expect(arm?.captures[0]?.url).toContain(`/captures/${round}/holyagent-sonnet/`)
      const after = bundle.rounds[0]
      expect(after).toMatchObject({
        verdict: before?.verdict,
        scores: before?.scores,
        gates: before?.gates,
        holyagent: before?.holyagent,
      })
      expect(after?.origins.map((origin) => origin.condition)).toEqual([
        "baseline",
        "holyagent",
        "holyagent-sonnet",
      ])
    }))

  test("the round names the judge kit's commit and what each condition was built from", () =>
    withCopy(async (folder, round) => {
      const plain = (await Effect.runPromise(buildBundle(folder))).rounds[0]
      expect(plain?.judgeKit).toBeNull()
      const manifest = (await Bun.file(join(folder, round, "baseline/manifest.json")).json()) as {
        hashes: { frontendDesign: string }
      }
      expect(plain?.origins).toEqual([
        { condition: "baseline", version: null, ref: manifest.hashes.frontendDesign },
        {
          condition: "holyagent",
          version: "0.5.1",
          ref: "e05330150809a074e3c84527184578cd8193cf28",
        },
      ])
      await edit(join(folder, round, "judge/scores.json"), (scores) => {
        scores["judgeKit"] = { commit: KIT }
      })
      const stamped = (await Effect.runPromise(buildBundle(folder))).rounds[0]
      expect(stamped?.judgeKit).toBe(KIT)
      expect(stamped?.contentHash).not.toBe(plain?.contentHash)
    }))
})

describe("a terminal round", () => {
  const withRound = async <A>(use: (folder: string) => Promise<A>) => {
    const folder = await mkdtemp(join(tmpdir(), "designbench-terminal-"))
    try {
      await writeTerminalRound(folder)
      return await use(folder)
    } finally {
      await rm(folder, { recursive: true, force: true })
    }
  }

  test("is exported with the terminal type's own gates, labelled as its spec words them", () =>
    withRound(async (folder) => {
      const bundle = await Effect.runPromise(buildBundle(folder))
      expect(bundle.rounds.map((round) => round.id)).toEqual([FIXTURE_ROUND])
      expect(bundle.rounds[0]).toMatchObject({
        type: "tui",
        verdict: "holyagent",
        gates: {
          baseline: { passed: 5, total: 6, failed: ["frames"] },
          holyagent: { passed: 6, total: 6, failed: [] },
        },
      })
      const run = bundle.runs.find((candidate) => candidate.id === `${FIXTURE_ROUND}/baseline`)
      expect(run?.type).toBe("tui")
      expect(Object.keys(run?.gates ?? {})).toEqual([
        "build",
        "typecheck",
        "lint",
        "runtime",
        "frames",
        "visions",
      ])
      expect(run?.gates["frames"]).toMatchObject({
        status: "fail",
        findings: ["vision 2 at 80x24: row 24 spans 79 cells, not 80"],
      })
      expect(run?.gatesPassed).toBe(5)
    }))

  test("keeps each picture's height and unit, and lists its frames and interaction files", () =>
    withRound(async (folder) => {
      const bundle = await Effect.runPromise(buildBundle(folder))
      const run = bundle.runs.find((candidate) => candidate.id === `${FIXTURE_ROUND}/holyagent`)
      expect(run?.captures).toHaveLength(6)
      expect(run?.captures[0]).toEqual({
        vision: 1,
        width: 80,
        height: 24,
        unit: "cell",
        url: `/captures/${FIXTURE_ROUND}/holyagent/vision-1-80x24.png`,
      })
      expect(run?.files.filter((file) => file.kind === "frame")).toHaveLength(6)
      expect(run?.files.find((file) => file.kind === "frame")).toEqual({
        kind: "frame",
        vision: 1,
        width: 80,
        height: 24,
        unit: "cell",
        url: `/captures/${FIXTURE_ROUND}/holyagent/frames/vision-1-80x24.json`,
      })
      expect(run?.files.map((file) => file.kind)).toContain("interaction")
      expect(run?.files.map((file) => file.kind)).toContain("interaction-step")
    }))

  test("is written with its frame and interaction files beside the pictures", () =>
    withRound(async (folder) => {
      const publicDir = await mkdtemp(join(tmpdir(), "designbench-terminal-public-"))
      try {
        const bundle = await Effect.runPromise(buildBundle(folder))
        await Effect.runPromise(writeBundle(bundle, folder, publicDir))
        const written = (await walk(publicDir)).map((path) => path.slice(publicDir.length + 1))
        const base = `captures/${FIXTURE_ROUND}/holyagent`
        expect(written).toContain(`${base}/vision-2-160x50.png`)
        expect(written).toContain(`${base}/frames/vision-2-160x50.json`)
        expect(written).toContain(`${base}/interaction/vision-1.json`)
        expect(written).toContain(`${base}/interaction/vision-1-step-1.png`)
      } finally {
        await rm(publicDir, { recursive: true, force: true })
      }
    }))

  test("is refused with the frame's path when a frame is not a terminal frame", () =>
    withRound(async (folder) => {
      const frame = join(folder, FIXTURE_ROUND, "holyagent/captures/frames/vision-1-80x24.json")
      await Bun.write(frame, JSON.stringify({ cols: 80 }))
      const error = await Effect.runPromise(Effect.flip(buildBundle(folder)))
      expect(error._tag).toBe("ExportFailed")
      expect(error.path).toContain("vision-1-80x24.json")
    }))
})

describe("the judge's scores of a round", () => {
  const holyagentOf = async (judged: Judged) => {
    const folder = await mkdtemp(join(tmpdir(), "designbench-judged-"))
    try {
      await writeTerminalRound(folder, { judged })
      const bundle = await Effect.runPromise(buildBundle(folder))
      const run = bundle.runs.find((candidate) => candidate.id === `${FIXTURE_ROUND}/holyagent`)
      const rows = bundle.judgeScores.filter(
        (row) => row.runId === "holyagent-tui-r1" && row.vision === 1,
      )
      return { run, rows, notes: bundle.judgeNotes }
    } finally {
      await rm(folder, { recursive: true, force: true })
    }
  }

  test("judged by criterion keep a row for each of the 15 criteria and add the mean of each group's criteria", async () => {
    const { run, rows } = await holyagentOf("criterion")
    expect(rows.map((row) => row.criterion)).toEqual([...CRITERION_IDS])
    expect(run?.judgeMean).toBe(300)
    expect(Object.keys(run?.criterionMeans ?? {})).toEqual([...CRITERION_IDS])
    // Two of the five visions are scored: a group's mean is two fifths of the mean of its criteria.
    expect(run?.groupMeans).toEqual({
      look: 280,
      arrangement: 297,
      adapts: 300,
      feel: 300,
      brief: 330,
    })
  })

  test("judged by group have a row for each of the five groups, no criterion means and the group's own mean", async () => {
    const { run, rows, notes } = await holyagentOf("group")
    expect(rows.map((row) => row.criterion)).toEqual([...GROUP_IDS])
    expect(rows[1]).toMatchObject({ criterion: "arrangement", score: 700 })
    expect(rows[1]?.note).toContain("arrangement read at 80x24")
    expect(run?.criterionMeans).toBeNull()
    expect(run?.groupMeans).toEqual({
      look: 260,
      arrangement: 280,
      adapts: 300,
      feel: 320,
      brief: 340,
    })
    // Each criterion takes the score of its group, so the run mean weighs a group by its criteria.
    expect(run?.judgeMean).toBe(296)
    expect(run?.visionMeans).toEqual([740, 740, 0, 0, 0])
    expect(notes.find((note) => note.round === FIXTURE_ROUND)?.criterion).toBe("arrangement")
  })
})

describe("a round the benchmark could not read", () => {
  test("is refused with the path of the file, not shown half-read", async () => {
    const copy = await mkdtemp(join(tmpdir(), "designbench-rounds-"))
    try {
      await cp(join(rounds, "2026-12-web-2/judge"), join(copy, "2026-12-web-2/judge"), {
        recursive: true,
      })
      await cp(
        join(rounds, "2026-12-web-2/baseline/capture.json"),
        join(copy, "2026-12-web-2/baseline/capture.json"),
      )
      const manifest = await Bun.file(join(rounds, "2026-12-web-2/baseline/manifest.json")).json()
      await Bun.write(
        join(copy, "2026-12-web-2/baseline/manifest.json"),
        JSON.stringify({ ...manifest, surprise: true }),
      )
      const error = await Effect.runPromise(Effect.flip(buildBundle(copy)))
      expect(error._tag).toBe("ExportFailed")
      expect(error.path).toContain("2026-12-web-2/baseline/manifest.json")
    } finally {
      await rm(copy, { recursive: true, force: true })
    }
  })
})

describe("a round's verdict", () => {
  const runs = { holyagent: "holyagent-web-r1", baseline: "baseline-web-r1" } as const
  const blinding = { A: "holyagent-web-r1", B: "baseline-web-r1" }

  test("is the judge's, with its blind label mapped back to the condition", () => {
    expect(readJudgeVerdict("result: Verdict B. B ships more.", blinding, runs)).toEqual({
      verdict: "baseline",
      margin: undefined,
    })
    expect(
      readJudgeVerdict("Verdict tie\n\nunder the 25-point margin I use", blinding, runs),
    ).toEqual({ verdict: "tie", margin: 25 })
    expect(readJudgeVerdict("Verdict C", blinding, runs).verdict).toBeUndefined()
    expect(readJudgeVerdict("no verdict here", blinding, runs).verdict).toBeUndefined()
  })

  test("falls back to a 25-point margin, so a small gap is a tie and not a win", () => {
    expect(DEFAULT_MARGIN).toBe(25)
    expect(verdictByMargin({ baseline: 766, holyagent: 775 })).toBe("tie")
    expect(verdictByMargin({ baseline: 750, holyagent: 775 })).toBe("tie")
    expect(verdictByMargin({ baseline: 749, holyagent: 775 })).toBe("holyagent")
    expect(verdictByMargin({ baseline: 804, holyagent: 644 })).toBe("baseline")
    expect(verdictByMargin({ baseline: 700, holyagent: 760 }, 80)).toBe("tie")
    expect(verdictByMargin({ baseline: null, holyagent: 760 })).toBeUndefined()
  })
})

describe("the persisted rows", () => {
  // The browser restores rows stored under SCHEMA_VERSION before the network answers, so a row
  // shape that changes without a bump renders stale rows that lack the new fields and throws.
  const keyPaths = (value: unknown, at = ""): Array<string> =>
    value === null || typeof value !== "object" || Array.isArray(value)
      ? [at]
      : Object.entries(value).flatMap(([key, inner]) => keyPaths(inner, `${at}.${key}`))

  test("a change to the row shape comes with a new schema version", async () => {
    const { SCHEMA_VERSION } = await import("../src/db/collections.ts")
    const bundle = await Effect.runPromise(buildBundle(rounds))
    const paths = [
      ...keyPaths(bundle.rounds[0], "round"),
      ...keyPaths(
        bundle.runs.find((run) => run.metrics !== null),
        "run",
      ),
    ]
    const shape = new Bun.CryptoHasher("sha256")
      .update([...new Set(paths)].toSorted().join("\n"))
      .digest("hex")
      .slice(0, 12)
    // A new shape takes a new version: update both together.
    expect({ version: SCHEMA_VERSION, shape }).toEqual({ version: 6, shape: "cdb4d2a0e570" })
  })
})

describe("the cost of a run by kind of token", () => {
  test("adds up to the recorded cost for every recorded run that was measured", async () => {
    const { runs } = await Effect.runPromise(buildBundle(rounds))
    const measured = runs.filter((run) => run.metrics !== null && run.costUsd !== null)
    expect(measured.length).toBeGreaterThan(0)
    for (const run of measured) {
      const total = Object.values(run.tokenCosts ?? {}).reduce((sum, cost) => sum + cost, 0)
      expect({ id: run.id, cost: total.toFixed(2) }).toEqual({
        id: run.id,
        cost: run.costUsd!.toFixed(2),
      })
    }
  })
})
