import { afterAll, describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { parseArgs } from "node:util"

import { $ } from "bun"

import { RUN_OPTIONS } from "./main.ts"
import { CRITERION_IDS } from "./rubrics/web-v1.ts"
import { aCapture, aManifest } from "./testing.ts"
import { DEFAULT_TYPE, isTypeId } from "./types/registry.ts"

describe("the run command's defaults", () => {
  const { values } = parseArgs({ args: [], options: RUN_OPTIONS, strict: true })

  test("a session may run for 90 minutes, and a plan limit is waited out for up to one 5-hour window", () => {
    expect(values["timeout-minutes"]).toBe("90")
    expect(Number(values["max-wait-minutes"])).toBeGreaterThanOrEqual(5 * 60)
  })

  test("a round reuses a stored baseline and runs a preflight unless told not to", () => {
    expect(values["no-reuse"]).toBe(false)
    expect(values["skip-preflight"]).toBe(false)
    expect(values["preflight-model"]).toBe("haiku")
    const given = parseArgs({
      args: ["--no-reuse", "--skip-preflight", "--preflight-model", "sonnet"],
      options: RUN_OPTIONS,
      strict: true,
    }).values
    expect(given["no-reuse"]).toBe(true)
    expect(given["skip-preflight"]).toBe(true)
    expect(given["preflight-model"]).toBe("sonnet")
  })

  test("--timeout-minutes and --max-wait-minutes set both limits", () => {
    const given = parseArgs({
      args: ["--timeout-minutes", "120", "--max-wait-minutes", "0"],
      options: RUN_OPTIONS,
      strict: true,
    }).values
    expect(given["timeout-minutes"]).toBe("120")
    expect(given["max-wait-minutes"]).toBe("0")
  })

  test("a round is of the web type unless --type names another registered one", () => {
    expect(values.type).toBe(DEFAULT_TYPE)
    expect(DEFAULT_TYPE).toBe("web")
    const given = parseArgs({ args: ["--type", "tui"], options: RUN_OPTIONS, strict: true }).values
    expect(given.type).toBe("tui")
    expect(isTypeId(given.type)).toBe(true)
    expect(isTypeId("print")).toBe(false)
  })
})

describe("the Sonnet-builder option", () => {
  test("is off unless --sonnet-builders is given", () => {
    expect(
      parseArgs({ args: [], options: RUN_OPTIONS, strict: true }).values["sonnet-builders"],
    ).toBe(false)
    const given = parseArgs({
      args: ["--sonnet-builders"],
      options: RUN_OPTIONS,
      strict: true,
    }).values
    expect(given["sonnet-builders"]).toBe(true)
  })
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

  const round = async (judged: boolean, holyagent: number, baseline: number) => {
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
      if (judged) {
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
      }
    }
    return dir
  }

  const repeats = async (dir: string) =>
    (
      await $`bun ${join(import.meta.dir, "main.ts")} repeats --round r --out ${dir}`.quiet().text()
    ).trim()

  test("prints the command for a second run when the judged conditions are under 50 points apart", async () => {
    const text = await repeats(await round(true, 780, 770))
    expect(text).toContain("under 50: run a second repeat of each condition")
    expect(text).toContain("mise run benchmark -- run --round r --holyagent")
    expect(text).toContain("--repeats 2")
  })

  test("says one run stands when the gap is 50 or more, and that an unjudged round has nothing to compare", async () => {
    expect(await repeats(await round(true, 820, 770))).toContain("one run of each condition stands")
    expect(await repeats(await round(false, 820, 770))).toContain("not judged yet or invalid")
  })
})
