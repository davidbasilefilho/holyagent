import { describe, expect, test } from "bun:test"
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join, relative } from "node:path"

import { Effect } from "effect"

import { REPOSITORY_ROOT } from "./assets.ts"
import {
  accessibilityCounts,
  accessibilityScans,
  captureType,
  decodeCapture,
  decodeManifest,
  decodeRoundTelemetry,
  decodeRunTelemetry,
  gateResults,
  type Manifest,
  type RenderEnvironment,
  screenshotsOf,
  sizeLabel,
} from "./schema.ts"
import { decodeEvaluation } from "./scores.ts"
import { listRuns, readManifest, writeCapture, writeManifest } from "./store.ts"
import { aCapture, aManifest, aScan, aTuiCapture, aViolation } from "./testing.ts"

const text = (value: unknown) => JSON.stringify(value)
const failure = (
  effect: Effect.Effect<unknown, { readonly _tag: string; readonly message: string }>,
) => Effect.runPromise(Effect.flip(effect))

describe("manifest decoding", () => {
  test("a HolyAgent run and a baseline run decode with every cell field", async () => {
    const holyagent = await Effect.runPromise(decodeManifest("m", text(aManifest("holyagent"))))
    expect(holyagent.cell.holyagent).toEqual({ version: "0.5.0", commit: "a".repeat(40) })
    expect(holyagent.cell).toMatchObject({
      harness: { name: "claude-code", version: "2.1.346" },
      model: "opus",
      effort: "high",
      type: "web",
      promptVersion: "tide-v1",
      starterVersion: "web-v1",
      repeat: 1,
    })
    expect(holyagent.hashes.prompt).toHaveLength(64)
    expect(holyagent.exit).toEqual({ status: "completed", code: 0 })
    expect(holyagent.tokens.output).toBe(2000)
    expect(holyagent.costUsd).toBe(1.5)
    const baseline = await Effect.runPromise(decodeManifest("m", text(aManifest("baseline"))))
    expect(baseline.cell.holyagent).toBe("none")
    expect(baseline.hashes.frontendDesign).toHaveLength(64)
  })

  test("the time limit and a plan-limit wait are recorded, and a manifest written before them still decodes", async () => {
    const waited = aManifest("holyagent", {
      timeoutMs: 5_400_000,
      attempts: [
        {
          startedAt: "2026-12-14T10:00:00Z",
          endedAt: "2026-12-14T10:05:00Z",
          outcome: "plan-limit",
          backoffMs: 3_600_000,
        },
        { startedAt: "2026-12-14T11:05:00Z", endedAt: "2026-12-14T11:20:00Z", outcome: "finished" },
      ],
    })
    const decoded = await Effect.runPromise(decodeManifest("m", text(waited)))
    expect(decoded.timeoutMs).toBe(5_400_000)
    expect(decoded.attempts.map((a) => a.outcome)).toEqual(["plan-limit", "finished"])
    const older = await Effect.runPromise(decodeManifest("m", text(aManifest("baseline"))))
    expect(older.timeoutMs).toBeUndefined()
  })

  test("a run records the brief set it was given, with its hash, and a manifest from before the briefs decodes without them", async () => {
    const base = aManifest("holyagent")
    const given = {
      ...base,
      cell: { ...base.cell, promptVersion: "tide-v2", briefsVersion: "visions-v1" },
      hashes: { ...base.hashes, briefs: "e".repeat(64) },
    }
    const decoded = await Effect.runPromise(decodeManifest("m", text(given)))
    expect(decoded.cell.briefsVersion).toBe("visions-v1")
    expect(decoded.hashes.briefs).toBe("e".repeat(64))
    const older = await Effect.runPromise(decodeManifest("m", text(base)))
    expect(older.cell.briefsVersion).toBeUndefined()
    expect(older.hashes.briefs).toBeUndefined()
    // The version and the hash go together: one without the other names a set nobody can check.
    const versionOnly = { ...base, cell: given.cell }
    const hashOnly = { ...base, hashes: given.hashes }
    for (const bad of [versionOnly, hashOnly])
      expect((await failure(decodeManifest("m", text(bad))))._tag).toBe("RecordInvalid")
  })

  test("a reused run names the run it came from, and only a baseline from another round can", async () => {
    const reused = aManifest("baseline", {
      round: "r2",
      reusedFrom: { round: "r1", runId: "baseline-web-r1" },
    })
    const decoded = await Effect.runPromise(decodeManifest("m", text(reused)))
    expect(decoded.reusedFrom).toEqual({ round: "r1", runId: "baseline-web-r1" })
    const own = { ...reused, reusedFrom: { round: "r2", runId: "baseline-web-r1" } }
    const holy = { ...aManifest("holyagent"), reusedFrom: reused.reusedFrom }
    for (const bad of [own, holy, { ...reused, reusedFrom: { round: "r1" } }])
      expect((await failure(decodeManifest("m", text(bad))))._tag).toBe("RecordInvalid")
  })

  test("an unknown field is refused at the top level and inside the cell", async () => {
    const top = await failure(decodeManifest("m", text({ ...aManifest("holyagent"), extra: 1 })))
    expect(top._tag).toBe("RecordInvalid")
    const manifest = aManifest("holyagent")
    const inner = await failure(
      decodeManifest("m", text({ ...manifest, cell: { ...manifest.cell, effortLevel: "x" } })),
    )
    expect(inner._tag).toBe("RecordInvalid")
  })

  test("a missing field, a bad hash and an unknown effort are refused", async () => {
    const { turns: _turns, ...withoutTurns } = aManifest("holyagent")
    expect((await failure(decodeManifest("m", text(withoutTurns))))._tag).toBe("RecordInvalid")
    const manifest = aManifest("holyagent")
    expect(
      (
        await failure(
          decodeManifest("m", text({ ...manifest, hashes: { ...manifest.hashes, prompt: "abc" } })),
        )
      )._tag,
    ).toBe("RecordInvalid")
    expect(
      (
        await failure(
          decodeManifest("m", text({ ...manifest, cell: { ...manifest.cell, effort: "ultra" } })),
        )
      )._tag,
    ).toBe("RecordInvalid")
  })

  test("domain rules: condition and cell agree, the skill hash fits the condition, time runs forward", async () => {
    const base = aManifest("baseline")
    const holy = aManifest("holyagent")
    const cases: ReadonlyArray<unknown> = [
      { ...base, cell: { ...base.cell, holyagent: holy.cell.holyagent } },
      { ...holy, cell: { ...holy.cell, holyagent: "none" } },
      { ...base, hashes: { prompt: base.hashes.prompt, starter: base.hashes.starter } },
      { ...holy, hashes: { ...holy.hashes, frontendDesign: "f".repeat(64) } },
      { ...holy, startedAt: "2026-12-14T10:00:00Z", endedAt: "2026-12-14T09:00:00Z" },
    ]
    for (const bad of cases)
      expect((await failure(decodeManifest("m", text(bad))))._tag).toBe("RecordInvalid")
  })

  test("a Sonnet-builder run decodes as a HolyAgent run under its own condition, and holds the same domain rules", async () => {
    const arm = aManifest("holyagent-sonnet")
    const decoded = await Effect.runPromise(decodeManifest("m", text(arm)))
    expect(decoded.condition).toBe("holyagent-sonnet")
    expect(decoded.cell.holyagent).toEqual({ version: "0.5.0", commit: "a".repeat(40) })
    const base = aManifest("baseline")
    const cases: ReadonlyArray<unknown> = [
      { ...arm, cell: { ...arm.cell, holyagent: "none" } },
      { ...arm, hashes: { ...arm.hashes, frontendDesign: "f".repeat(64) } },
      { ...base, condition: "holyagent-sonnet" },
    ]
    for (const bad of cases)
      expect((await failure(decodeManifest("m", text(bad))))._tag).toBe("RecordInvalid")
  })

  test("the render environment is read back whole, and a manifest written before it still decodes", async () => {
    const render: RenderEnvironment = {
      source: "playwright",
      executable: "~/.cache/ms-playwright/chromium/chrome",
      version: "136.0.7103.25",
      headless: "launched",
    }
    const decoded = await Effect.runPromise(
      decodeManifest("m", text({ ...aManifest("holyagent"), render })),
    )
    expect(decoded.render).toEqual(render)
    const failed: RenderEnvironment = {
      source: "none",
      executable: null,
      version: null,
      headless: "failed",
      detail: "x",
    }
    expect(
      (
        await Effect.runPromise(
          decodeManifest("m", text({ ...aManifest("baseline"), render: failed })),
        )
      ).render,
    ).toEqual(failed)
    expect(
      (await Effect.runPromise(decodeManifest("m", text(aManifest("holyagent"))))).render,
    ).toBeUndefined()
  })

  test("the render environment refuses an unknown source, an unknown launch result and an unknown field", async () => {
    const render = { source: "playwright", executable: null, version: null, headless: "launched" }
    for (const bad of [
      { ...render, source: "firefox" },
      { ...render, headless: "maybe" },
      { ...render, extra: 1 },
    ])
      expect(
        (await failure(decodeManifest("m", text({ ...aManifest("holyagent"), render: bad }))))._tag,
      ).toBe("RecordInvalid")
  })

  test("a capture report refuses unknown fields and unknown gates", async () => {
    const report = aCapture("holyagent-web-r1", "pass")
    expect((await Effect.runPromise(decodeCapture("c", text(report)))).screenshots).toHaveLength(15)
    expect((await failure(decodeCapture("c", text({ ...report, extra: 1 }))))._tag).toBe(
      "RecordInvalid",
    )
    expect(
      (
        await failure(
          decodeCapture(
            "c",
            text({ ...report, gates: { ...report.gates, speed: report.gates.build } }),
          ),
        )
      )._tag,
    ).toBe("RecordInvalid")
  })
})

describe("the axe scans of a web report", () => {
  const scans = [
    aScan(1, 375, [aViolation("target-size", "serious", 3), aViolation("region", "moderate")]),
    aScan(1, 1280),
    aScan(2, 1280, [aViolation("image-alt", "critical")], "interacted"),
  ]
  const report = { ...aCapture("holyagent-web-r1", "pass"), accessibility: scans }

  test("the scans are read back whole, and a report written before them still decodes", async () => {
    const decoded = await Effect.runPromise(decodeCapture("c", text(report)))
    expect(accessibilityScans(decoded)).toEqual(scans)
    expect(
      accessibilityScans(
        await Effect.runPromise(decodeCapture("c", text(aCapture("holyagent-web-r1", "pass")))),
      ),
    ).toBeUndefined()
  })

  test("a scan refuses an unknown field, an unknown rating and a vision that does not exist", async () => {
    const [first = aScan(1, 375)] = scans
    for (const bad of [
      { ...first, html: "<img>" },
      { ...first, violations: [{ ...aViolation("x"), impact: "severe" }] },
      { ...first, vision: 6 },
    ])
      expect(
        (await failure(decodeCapture("c", text({ ...report, accessibility: [bad] }))))._tag,
      ).toBe("RecordInvalid")
  })

  test("a run's findings are counted in rule violations: all, serious or critical and touch-target", () => {
    expect(accessibilityCounts(scans)).toEqual({ findings: 3, serious: 2, targetSize: 1 })
    expect(accessibilityCounts([])).toEqual({ findings: 0, serious: 0, targetSize: 0 })
  })

  test("a terminal report holds no scans", async () => {
    const tui = await Effect.runPromise(
      decodeCapture("c", text(aTuiCapture("holyagent-tui-r1", "pass"))),
    )
    expect(accessibilityScans(tui)).toBeUndefined()
  })
})

describe("capture reports of other types", () => {
  test("a terminal report decodes with its own gates, cell sizes and extra files", async () => {
    const report = await Effect.runPromise(
      decodeCapture("c", text(aTuiCapture("holyagent-tui-r1", "pass"))),
    )
    expect(captureType(report)).toBe("tui")
    expect(Object.keys(gateResults(report))).toEqual([
      "build",
      "typecheck",
      "lint",
      "runtime",
      "frames",
      "visions",
    ])
    expect(screenshotsOf(report)[0]).toEqual({
      vision: 1,
      label: "80x24",
      file: "captures/vision-1-80x24.png",
    })
    expect(report.type === "tui" ? report.files[0]?.kind : undefined).toBe("interaction")
  })

  test("a web report may name its type, and one without it is still a web report", async () => {
    const web = aCapture("holyagent-web-r1", "pass")
    const named = await Effect.runPromise(decodeCapture("c", text({ ...web, type: "web" })))
    expect(captureType(named)).toBe("web")
    expect(captureType(await Effect.runPromise(decodeCapture("c", text(web))))).toBe("web")
    expect(screenshotsOf(named)[0]?.label).toBe("375px")
  })

  test("a terminal report refuses the web gates, a missing gate, an unknown type and an excess key", async () => {
    const report = aTuiCapture("holyagent-tui-r1", "pass")
    const { frames: _frames, ...missing } = report.gates
    const web = aCapture("holyagent-web-r1", "pass")
    const cases = [
      { ...report, gates: web.gates },
      { ...report, gates: missing },
      { ...report, type: "print" },
      { ...report, files: [{ ...report.files[0], extra: 1 }] },
      { ...report, screenshots: [{ ...report.screenshots[0], unit: "em" }] },
    ]
    for (const bad of cases)
      expect((await failure(decodeCapture("c", text(bad))))._tag).toBe("RecordInvalid")
  })

  test("a size reads as pixels or cells", () => {
    expect(sizeLabel({ width: 375, unit: "px" })).toBe("375px")
    expect(sizeLabel({ width: 1280, height: 800, unit: "px" })).toBe("1280x800px")
    expect(sizeLabel({ width: 80, height: 24, unit: "cell" })).toBe("80x24")
  })
})

describe("the recorded rounds still decode", () => {
  const rounds = join(REPOSITORY_ROOT, "benchmark", "rounds")
  const files = async (name: string) => {
    const found: Array<string> = []
    const walk = async (dir: string): Promise<void> => {
      for (const entry of await readdir(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name)
        if (entry.isDirectory() && entry.name !== "workspace" && entry.name !== "export")
          await walk(path)
        else if (entry.isFile() && entry.name === name) found.push(path)
      }
    }
    await walk(rounds)
    return found
  }
  /** Decodes every record of this name, and gives the folders that hold one, inside the rounds. */
  const decodeAll = async (
    name: string,
    decode: (path: string, text: string) => Effect.Effect<unknown, { readonly message: string }>,
  ) => {
    const paths = await files(name)
    for (const path of paths) await Effect.runPromise(decode(path, await readFile(path, "utf8")))
    return paths.map((path) => relative(rounds, dirname(path)).replaceAll("\\", "/")).toSorted()
  }
  const recorded = async () =>
    (await readdir(rounds, { withFileTypes: true }))
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .toSorted()
  /** Rounds 1 and 2 ran before the runner recorded telemetry. */
  const measured = (path: string) => !/^2026-12-web-[12](\/|$)/.test(path)

  test("every run has a manifest and a capture report, and every round its judge's scores", async () => {
    const runs = await decodeAll("manifest.json", decodeManifest)
    expect(await decodeAll("capture.json", decodeCapture)).toEqual(runs)
    const judged = await decodeAll("scores.json", decodeEvaluation)
    for (const round of await recorded()) {
      expect({ round, runs: runs.some((run) => run.startsWith(`${round}/`)) }).toEqual({
        round,
        runs: true,
      })
      expect(judged).toContain(`${round}/judge`)
    }
  })

  test("every run and round from the third on has its telemetry", async () => {
    const runs = (await decodeAll("manifest.json", decodeManifest)).filter(measured)
    expect(await decodeAll("telemetry.json", decodeRunTelemetry)).toEqual(runs)
    expect(await decodeAll("telemetry-summary.json", decodeRoundTelemetry)).toEqual(
      (await recorded()).filter(measured),
    )
  })
})

describe("the run store", () => {
  const withFolder = async (use: (folder: string) => Promise<void>) => {
    const folder = await mkdtemp(join(tmpdir(), "benchmark-store-"))
    try {
      await use(folder)
    } finally {
      await rm(folder, { recursive: true, force: true })
    }
  }

  test("a finished run is never rewritten", async () => {
    await withFolder(async (folder) => {
      const dir = join(folder, "r1", "holyagent-web-r1")
      const manifest = aManifest("holyagent")
      await Effect.runPromise(writeManifest(dir, manifest))
      const before = await readFile(join(dir, "manifest.json"), "utf8")
      const changed: Manifest = { ...manifest, turns: 999 }
      const error = await failure(writeManifest(dir, changed))
      expect(error._tag).toBe("RecordExists")
      expect(await readFile(join(dir, "manifest.json"), "utf8")).toBe(before)
      const stored = await Effect.runPromise(readManifest(dir))
      expect(stored.turns).toBe(manifest.turns)
      await Effect.runPromise(writeCapture(dir, aCapture(manifest.runId, "pass")))
      expect((await failure(writeCapture(dir, aCapture(manifest.runId, "fail"))))._tag).toBe(
        "RecordExists",
      )
    })
  })

  test("listing reads each run's manifest and capture, and shows a damaged manifest instead of hiding it", async () => {
    await withFolder(async (folder) => {
      await Effect.runPromise(
        writeManifest(join(folder, "r1", "holyagent-web-r1"), aManifest("holyagent")),
      )
      await Effect.runPromise(
        writeCapture(join(folder, "r1", "holyagent-web-r1"), aCapture("holyagent-web-r1", "pass")),
      )
      await Effect.runPromise(
        writeManifest(join(folder, "r1", "baseline-web-r1"), aManifest("baseline")),
      )
      await Bun.write(join(folder, "r1", "broken-web-r1", "manifest.json"), "{}")
      await Bun.write(join(folder, "r1", "unfinished-web-r1", "session.jsonl"), "")
      const runs = await Effect.runPromise(listRuns(folder))
      expect(runs.map((run) => run.runId)).toEqual([
        "baseline-web-r1",
        "broken-web-r1",
        "holyagent-web-r1",
      ])
      expect(runs.find((run) => run.runId === "holyagent-web-r1")?.capture).toBeDefined()
      expect(runs.find((run) => run.runId === "baseline-web-r1")?.capture).toBeUndefined()
      expect("cell" in (runs.find((run) => run.runId === "broken-web-r1")?.manifest ?? {})).toBe(
        false,
      )
    })
  })
})
