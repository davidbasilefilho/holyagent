import { afterAll, describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { parseArgs } from "node:util"

import { $ } from "bun"

import { RUN_OPTIONS } from "./main.ts"
import { CRITERION_IDS } from "./rubrics/web-v1.ts"
import { aCapture, aManifest } from "./testing.ts"

// Each of these spends on a round when it is on, so a round that names none of them must not.
test("a round reuses the stored baseline and takes no extra builders unless told to", () => {
  const { values } = parseArgs({ args: [], options: RUN_OPTIONS, strict: true })
  expect(values).toMatchObject({ "no-reuse": false, "sonnet-builders": false })
})

describe("the repeats command", () => {
  const out: Array<string> = []
  afterAll(async () => {
    for (const path of out) await rm(path, { recursive: true, force: true })
  })

  const scores = (runId: string, score: number) => ({
    runId,
    visions: [1, 2, 3, 4, 5].map((vision) => ({
      vision,
      criteria: Object.fromEntries(CRITERION_IDS.map((id) => [id, { score, note: "seen" }])),
      elementNotes: [],
    })),
  })

  const round = async (holyagent: number, baseline: number) => {
    const dir = await mkdtemp(join(tmpdir(), "benchmark-repeats-"))
    out.push(dir)
    for (const condition of ["holyagent", "baseline"] as const) {
      const folder = join(dir, "r", condition)
      await mkdir(folder, { recursive: true })
      const runId = `${condition}-web-r1`
      await writeFile(
        join(folder, "manifest.json"),
        JSON.stringify(aManifest(condition, { round: "r", runId })),
      )
      await writeFile(join(folder, "capture.json"), JSON.stringify(aCapture(runId, "pass")))
    }
    await mkdir(join(dir, "r", "judge"), { recursive: true })
    await writeFile(
      join(dir, "r", "judge", "scores.json"),
      JSON.stringify({
        schemaVersion: 1,
        category: "web",
        rubric: "web-v1",
        evaluator: { kind: "judge", id: "blinded-judge" },
        runs: [scores("holyagent-web-r1", holyagent), scores("baseline-web-r1", baseline)],
      }),
    )
    return dir
  }

  const repeats = async (dir: string) =>
    (
      await $`bun ${join(import.meta.dir, "main.ts")} repeats --round r --out ${dir}`.quiet().text()
    ).trim()

  test("prints the command for a second run when the judged conditions are under 50 points apart", async () => {
    const text = await repeats(await round(780, 770))
    expect(text).toContain("under 50: run a second repeat of each condition")
    expect(text).toContain("mise run benchmark -- run --round r --holyagent")
    expect(text).toContain("--repeats 2")
  })
})
