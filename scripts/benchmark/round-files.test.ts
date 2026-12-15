import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { Effect } from "effect"

import { parseJudgeReport, readJudgeReport, readRoundFile } from "./round-files.ts"

const REPORT = `Blinding: A=baseline (Anthropic frontend-design skill), B=holyagent

result: Verdict A. Build A ships five complete, working visions, scored 603 of 750. Build B scores 498 of 750.
changed: none.
judge-report: A wins (603 vs 498 of 750). A has five complete, distinct, working visions.

=== FULL REPORT ===

A1 (total 127)
- design system 9: consistent.
A2 (total 113)
A3 (total 124)
A4 (total 113)
A5 (total 126)
B1 (total 123)
B2 (total 130)
B3 (total 120)
B4 (total 95)
B5 (total 30): 1 on every axis. Evidence for all 15: the placeholder heading plus one sentence.

Totals: A = 127 + 113 + 124 + 113 + 126 = 603. B = 123 + 130 + 120 + 95 + 30 = 498.
A1 (total 127)
`

describe("the judge report", () => {
  test("sums each build's vision totals and undoes the blinding", () => {
    expect(parseJudgeReport(REPORT)).toEqual({
      verdict: "baseline",
      summary: "A wins (603 vs 498 of 750). A has five complete, distinct, working visions.",
      holyagent: 498,
      baseline: 603,
      max: 750,
    })
  })

  test("reads the other blinding, a tie, and keeps what it cannot read as null", () => {
    const swapped = REPORT.replace("A=baseline", "A=holyagent").replace("B=holyagent", "B=baseline")
    expect(parseJudgeReport(swapped)).toMatchObject({
      verdict: "holyagent",
      holyagent: 603,
      baseline: 498,
    })
    expect(parseJudgeReport(REPORT.replace("Verdict A", "Verdict tie")).verdict).toBe("tie")
    expect(parseJudgeReport("No numbers here.")).toEqual({
      verdict: null,
      summary: null,
      holyagent: null,
      baseline: null,
      max: null,
    })
    expect(parseJudgeReport(REPORT.replace(/^Blinding:.*$/m, "")).verdict).toBeNull()
  })
})

describe("the round's own files", () => {
  let dir = ""
  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "benchmark-round-files-"))
  })
  afterAll(async () => {
    await rm(dir, { recursive: true, force: true })
  })

  test("a round with no round.json or judge report has none", async () => {
    expect(await Effect.runPromise(readRoundFile(dir))).toBeUndefined()
    expect(await Effect.runPromise(readJudgeReport(dir))).toBeUndefined()
  })

  test("reads the reason a round is invalid and the changes it produced", async () => {
    await writeFile(
      join(dir, "round.json"),
      JSON.stringify({
        invalid: "print mode stopped background agents",
        changes: [
          { title: "fix print mode", pr: 329, url: "https://github.com/o/r/pull/329" },
          { title: "plain" },
        ],
      }),
    )
    expect(await Effect.runPromise(readRoundFile(dir))).toEqual({
      invalid: "print mode stopped background agents",
      changes: [
        { title: "fix print mode", pr: 329, url: "https://github.com/o/r/pull/329" },
        { title: "plain" },
      ],
    })
  })

  test("refuses an unknown field, a link that is not https and a damaged file", async () => {
    for (const text of [
      JSON.stringify({ invalid: "x", extra: 1 }),
      JSON.stringify({ changes: [{ title: "x", url: "http://example.test" }] }),
      "{",
    ]) {
      await writeFile(join(dir, "round.json"), text)
      const failure = await Effect.runPromise(Effect.flip(readRoundFile(dir)))
      expect(failure._tag).toBe("RecordInvalid")
    }
  })

  test("reads the judge report as written", async () => {
    await mkdir(join(dir, "judge"), { recursive: true })
    await writeFile(join(dir, "judge", "report.md"), REPORT)
    expect(await Effect.runPromise(readJudgeReport(dir))).toBe(REPORT)
  })
})
