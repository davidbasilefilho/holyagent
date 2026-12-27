import { afterEach, describe, expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { Effect } from "effect"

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

  test("writes no report without notes, and leaves one that is there", async () => {
    const { judge } = await judged({ "scores.json": scores(), [REPORT_FILE]: "# by hand\n" })
    expect((await failure(judge))._tag).toBe("ReportInputMissing")
    await Bun.write(join(judge, NOTES_FILE), "  \n")
    expect((await failure(judge)).message).toContain(NOTES_FILE)
    expect(await Bun.file(join(judge, REPORT_FILE)).text()).toBe("# by hand\n")
  })
})
