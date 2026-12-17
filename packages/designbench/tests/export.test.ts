import { describe, expect, test } from "bun:test"
import { cp, mkdtemp, readdir, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"

import { Effect } from "effect"

import { buildBundle, writeBundle } from "../scripts/export-data.ts"
import { DEFAULT_MARGIN, readJudgeVerdict, verdictByMargin } from "../src/shared/verdict.ts"

const rounds = resolve(import.meta.dir, "../../../benchmark/rounds")

const walk = async (dir: string): Promise<Array<string>> =>
  (await readdir(dir, { recursive: true, withFileTypes: true }))
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))

describe("the recorded rounds", () => {
  test("become a rounds list with each round's verdict, judge scores and gate summary", async () => {
    const bundle = await Effect.runPromise(buildBundle(rounds))
    expect(bundle.rounds.map((round) => round.id)).toEqual([
      "2026-12-web-3",
      "2026-12-web-2",
      "2026-12-web-1",
    ])
    const [third, second, first] = bundle.rounds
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
        "2026-12-web-3",
        "2026-12-web-2",
        "2026-12-web-1",
      ])
    } finally {
      await rm(publicDir, { recursive: true, force: true })
    }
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
