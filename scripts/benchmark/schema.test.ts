import { describe, expect, test } from "bun:test"
import { mkdtemp, readFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { Effect } from "effect"

import { decodeCapture, decodeManifest, type Manifest } from "./schema.ts"
import { listRuns, readManifest, writeCapture, writeManifest } from "./store.ts"
import { aCapture, aManifest } from "./testing.ts"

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
