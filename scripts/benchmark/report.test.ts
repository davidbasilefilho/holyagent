import { afterEach, describe, expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { $ } from "bun"
import { Effect } from "effect"

import { readRound } from "./compare.ts"
import { NOTES_FILE, REPORT_FILE, writeReport } from "./report.ts"
import { anEvaluationText } from "./testing.ts"

const made: Array<string> = []
afterEach(async () => {
  for (const path of made.splice(0)) await rm(path, { recursive: true, force: true })
})

/** A round's folder whose judge folder holds these files. */
const judged = async (files: Readonly<Record<string, string>>) => {
  const rounds = await mkdtemp(join(tmpdir(), "report-test-"))
  made.push(rounds)
  const judge = join(rounds, "r", "judge")
  for (const [name, text] of Object.entries(files)) await Bun.write(join(judge, name), text)
  return { rounds, judge }
}

const FACTS = { toolLine: "tool: browser-use 1.0.12", frames: 112, bytes: 5_452_595 }

const NOTES = `judge-report: B holds up better. A has a sparse first vision.

Verdict B

Verified: the add button of A1 is 40 by 40 px (frame recordings/s/0001.jpg).

Corrections

- A1: was "Verdict A" in a draft; the 1280 px view changed the Layout score.
`

/** Vision 1 of A scores 900, 600, 900, 800 and 900 by group; every other vision 600. */
const scores = () => {
  const evaluation = JSON.parse(anEvaluationText({ B: 800, A: 600 }))
  const groups = evaluation.runs[1].visions[0].groups
  groups.look.score = 900
  groups.adapts.score = 900
  groups.feel.score = 800
  groups.brief.score = 900
  return JSON.stringify(evaluation)
}

const failure = async (judge: string) => Effect.runPromise(Effect.flip(writeReport(judge, FACTS)))

const command = async (rounds: string) => {
  const result = await $`bun ${join(import.meta.dir, "main.ts")} report --round r --out ${rounds}`
    .quiet()
    .nothrow()
  return {
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }
}

describe.each(["tui", "desktop"] as const)("the report command on a %s round", (type) => {
  test("composes the report from the scores and the notes, with no tool or trace line", async () => {
    const { rounds, judge } = await judged({
      "scores.json": anEvaluationText({ A: 550, B: 850 }, type),
      [NOTES_FILE]: NOTES,
    })
    const result = await command(rounds)
    expect(result).toMatchObject({ exitCode: 0, stderr: "" })
    expect(result.stdout.trim()).toBe(`report: ${join(judge, REPORT_FILE)}`)
    const report = await Bun.file(join(judge, REPORT_FILE)).text()
    expect(report).toStartWith("## Scores")
    expect(report).toContain("A1 (mean 550)")
    expect(report).toContain("Build A: mean 550 of 1000\nBuild B: mean 850 of 1000")
    expect(report).not.toContain("Trace:")
    expect(report).toEndWith(`\n\n${NOTES}`)
  })

  test("exits 1 naming the missing notes, and writes no report", async () => {
    const { rounds, judge } = await judged({ "scores.json": anEvaluationText({ A: 550 }, type) })
    const result = await command(rounds)
    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain(`${join(judge, NOTES_FILE)} is missing or empty`)
    expect(await Bun.file(join(judge, REPORT_FILE)).exists()).toBe(false)
  })

  test("exits 1 on scores the rubric refuses, and leaves a report that is there", async () => {
    const { rounds, judge } = await judged({
      "scores.json": anEvaluationText({ A: 1200 }, type),
      [NOTES_FILE]: NOTES,
      [REPORT_FILE]: "# by hand\n",
    })
    const result = await command(rounds)
    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain(join(judge, "scores.json"))
    expect(await Bun.file(join(judge, REPORT_FILE)).text()).toBe("# by hand\n")
  })
})

describe("the report command on a web round", () => {
  const kit = JSON.stringify({
    browserUse: "1.0.12",
    browserHarness: "0.1.16",
    python: "3.11.18",
    range: ">=1.0.0,<2.0.0",
    frame: { maxDimension: 480, maxBytes: 24000, qualities: [55, 35] },
  })

  test("adds the tool line and trace figures the kit recorded", async () => {
    const { rounds, judge } = await judged({
      "scores.json": scores(),
      [NOTES_FILE]: NOTES,
      "trace/kit.json": kit,
    })
    expect((await command(rounds)).exitCode).toBe(0)
    const report = await Bun.file(join(judge, REPORT_FILE)).text()
    expect(report).toStartWith(
      "tool: browser-use 1.0.12 (browser-harness 0.1.16) on CPython 3.11.18, range >=1.0.0,<2.0.0\n",
    )
    expect(report).toContain(`Trace: 0 frames, ${kit.length} bytes`)
  })

  test("exits 1 on a kit record that does not decode", async () => {
    const { rounds, judge } = await judged({
      "scores.json": scores(),
      [NOTES_FILE]: NOTES,
      "trace/kit.json": "{}",
    })
    const result = await command(rounds)
    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain(join(judge, "trace", "kit.json"))
    expect(await Bun.file(join(judge, REPORT_FILE)).exists()).toBe(false)
  })
})

describe("writeReport", () => {
  test("computes each vision's and run's mean from the scores and appends the notes unchanged", async () => {
    const { judge } = await judged({ "scores.json": scores(), [NOTES_FILE]: NOTES })
    const path = await Effect.runPromise(writeReport(judge, FACTS))
    expect(path).toBe(join(judge, REPORT_FILE))
    const report = await Bun.file(path).text()
    // (900 x 2 + 600 x 6 + 900 x 2 + 800 x 3 + 900 x 2) / 15 = 760, and (760 + 4 x 600) / 5 = 632.
    expect(report).toContain("A1 (mean 760)\nA2 (mean 600)")
    expect(report).toContain("B1 (mean 800)")
    expect(report).toContain("Build A: mean 632 of 1000\nBuild B: mean 800 of 1000")
    expect(report).toContain("tool: browser-use 1.0.12")
    expect(report).toContain("Trace: 112 frames, 5452595 bytes")
    expect(report).toEndWith(`\n\n${NOTES}`)
  })

  test("names runs by the judge's labels once the scores are unblinded", async () => {
    const unblinded = JSON.parse(anEvaluationText({ "baseline-web-r1": 600 }))
    unblinded.blinding = { B: "baseline-web-r1" }
    const { judge } = await judged({
      "scores.json": JSON.stringify(unblinded),
      [NOTES_FILE]: NOTES,
    })
    const report = await Bun.file(await Effect.runPromise(writeReport(judge, FACTS))).text()
    expect(report).toContain("B1 (mean 600)")
    expect(report).toContain("Build B: mean 600 of 1000")
  })

  test("gives compare the verdict the judge stated in its notes", async () => {
    const { rounds, judge } = await judged({ "scores.json": scores(), [NOTES_FILE]: NOTES })
    await Effect.runPromise(writeReport(judge, FACTS))
    const record = await Effect.runPromise(readRound(rounds, "r"))
    expect(record.judge?.verdict).toBe("B")
    expect(record.judge?.margin).toBeUndefined()
  })

  test("writes no report without notes, and leaves one that is there", async () => {
    const { judge } = await judged({ "scores.json": scores(), [REPORT_FILE]: "# by hand\n" })
    expect((await failure(judge))._tag).toBe("ReportInputMissing")
    await Bun.write(join(judge, NOTES_FILE), "  \n")
    expect((await failure(judge)).message).toContain(NOTES_FILE)
    expect(await Bun.file(join(judge, REPORT_FILE)).text()).toBe("# by hand\n")
  })

  test("refuses scores that do not decode", async () => {
    const { judge } = await judged({ "scores.json": "{}", [NOTES_FILE]: NOTES })
    expect((await failure(judge))._tag).toBe("RecordInvalid")
    expect(await Bun.file(join(judge, REPORT_FILE)).exists()).toBe(false)
  })
})
