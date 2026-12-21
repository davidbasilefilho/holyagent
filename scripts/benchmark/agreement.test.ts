import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { Effect } from "effect"

import { agreementCommand, renderAgreement, roundAgreement } from "./agreement.ts"
import { GROUP_IDS, HUMAN_GROUPS } from "./scores.ts"
import type { Versus } from "./scores.ts"

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`

type Marks = Record<string, { readonly score: number; readonly versus: Versus }>

/** A person's vision: each group at `score` (or as `marks` say) and the mark against the baseline. */
const personVision = (vision: number, score: number, versus: Versus, marks: Marks = {}) => {
  const groups = Object.fromEntries(
    HUMAN_GROUPS.map((group) => [group.id, marks[group.id] ?? { score, versus }]),
  )
  return {
    vision,
    criteria: Object.fromEntries(
      HUMAN_GROUPS.flatMap((group) =>
        group.criteria.map((id) => [id, { score: groups[group.id]!.score, note: "" }]),
      ),
    ),
    groups,
    elementNotes: [],
  }
}

const personFile = (visions: ReadonlyArray<ReturnType<typeof personVision>>, id = "person") => ({
  schemaVersion: 1,
  category: "web",
  rubric: "web-v1",
  evaluator: { kind: "human", id },
  runs: [{ runId: "holyagent-web-r1", visions }],
})

/** A judge's run: each vision's groups score `scores[vision - 1]`, or as `scores` maps them. */
const judgeRun = (runId: string, scores: ReadonlyArray<number | Record<string, number>>) => ({
  runId,
  visions: scores.map((score, index) => ({
    vision: index + 1,
    groups: Object.fromEntries(
      GROUP_IDS.map((id) => [
        id,
        { score: typeof score === "number" ? score : (score[id] ?? 500), note: "seen" },
      ]),
    ),
    elementNotes: [],
  })),
})

const judgeFile = (
  holyagent: ReadonlyArray<number | Record<string, number>>,
  baseline: ReadonlyArray<number | Record<string, number>>,
) => ({
  schemaVersion: 1,
  category: "web",
  rubric: "web-v3",
  evaluator: { kind: "judge", id: "blinded-judge" },
  runs: [judgeRun("holyagent-web-r1", holyagent), judgeRun("baseline-web-r1", baseline)],
})

const FIVE = [1, 2, 3, 4, 5]
const same = (score: number): Array<number> => FIVE.map(() => score)

let root = ""
let round = ""

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "agreement-"))
  round = join(root, "r")
  await mkdir(join(round, "human"), { recursive: true })
  await mkdir(join(round, "judge"), { recursive: true })
})
afterEach(() => rm(root, { recursive: true, force: true }))

const write = async (human: unknown, judge: unknown, file = "person.json") => {
  await writeFile(join(round, "human", file), json(human))
  await writeFile(join(round, "judge", "scores.json"), json(judge))
}

const agreements = () => Effect.runPromise(roundAgreement(round))

describe("the agreement of a person and the judge", () => {
  test("counts every group of every vision as agreeing when scores are close and compare the same way", async () => {
    await write(
      personFile(FIVE.map((vision) => personVision(vision, 600, "better"))),
      judgeFile(same(800), same(500)),
    )
    const [agreement] = await agreements()
    expect(agreement?.compared).toBe(FIVE.length * HUMAN_GROUPS.length)
    expect(agreement?.strong).toEqual([])
  })

  test("lists a group cell the person and the judge score 300 or more apart, and not one 250 apart", async () => {
    await write(
      personFile([
        personVision(1, 500, "equal", { look: { score: 500, versus: "equal" } }),
        personVision(2, 500, "equal", { arrangement: { score: 500, versus: "equal" } }),
        ...[3, 4, 5].map((vision) => personVision(vision, 500, "equal")),
      ]),
      judgeFile([{ look: 800 }, { arrangement: 750 }, 500, 500, 500], same(600)),
    )
    const [agreement] = await agreements()
    const cells = (agreement?.strong ?? []).map((cell) => [cell.vision, cell.group, cell.reasons])
    expect(cells).toEqual([[1, "look", ["300 points apart"]]])
  })

  test("lists a cell where the person's mark and the judge's lead over the baseline point opposite ways, however close the scores", async () => {
    await write(
      personFile([
        personVision(1, 600, "worse"),
        personVision(2, 600, "better"),
        personVision(3, 600, "equal"),
        personVision(4, 600, "worse"),
        personVision(5, 600, "better"),
      ]),
      // The judge leads in visions 1 and 3, trails in 2, ties in 4 and leads in 5.
      judgeFile([650, 550, 650, 600, 650], [600, 600, 600, 600, 600]),
    )
    const [agreement] = await agreements()
    const parted = new Set((agreement?.strong ?? []).map((cell) => cell.vision))
    expect([...parted]).toEqual([1, 2])
    expect(agreement?.strong[0]?.reasons[0]).toBe(
      "person says worse, judge's lead over the other run is +50",
    )
    expect(agreement?.strong[0]?.versus).toBe("worse")
    expect(agreement?.strong[0]?.judgeLead).toBe(50)
  })

  test("compares a mark on the baseline's run against the judge's lead of that run", async () => {
    const human = personFile(FIVE.map((vision) => personVision(vision, 600, "better")))
    human.runs[0]!.runId = "baseline-web-r1"
    await write(human, judgeFile(same(700), same(550)))
    const [agreement] = await agreements()
    expect(agreement?.strong.map((cell) => cell.reasons[0])).toContain(
      "person says better, judge's lead over the other run is -150",
    )
  })

  test("compares a mark on the Sonnet-builder arm's run against the baseline's, not against a run named for a prefix", async () => {
    const human = personFile(FIVE.map((vision) => personVision(vision, 600, "better")))
    human.runs[0]!.runId = "holyagent-sonnet-web-r1"
    const judge = judgeFile(same(900), same(600))
    judge.runs.push(judgeRun("holyagent-sonnet-web-r1", same(550)))
    await write(human, judge)
    const [agreement] = await agreements()
    expect(agreement?.strong.map((cell) => cell.reasons[0])).toContain(
      "person says better, judge's lead over the other run is -50",
    )
  })

  test("fails for a run the person scored and the judge's file lacks, and for a round with no human file", async () => {
    const human = personFile(FIVE.map((vision) => personVision(vision, 600, "better")))
    human.runs[0]!.runId = "holyagent-web-r2"
    await write(human, judgeFile(same(600), same(600)))
    expect(await Effect.runPromise(Effect.flip(roundAgreement(round)))).toMatchObject({
      _tag: "BenchmarkUsage",
    })
    await rm(join(round, "human", "person.json"))
    expect((await Effect.runPromise(Effect.flip(roundAgreement(round)))).message).toContain(
      "holds no human file",
    )
  })
})

describe("the agreement report", () => {
  test("prints the agreement count and each part, and says what to do", async () => {
    await write(
      personFile([
        personVision(1, 900, "worse"),
        ...[2, 3, 4, 5].map((v) => personVision(v, 600, "equal")),
      ]),
      judgeFile(same(500), same(500)),
    )
    const text = renderAgreement("r", await agreements())
    expect(text).toContain("r, person: 16 of 20 cells agree, 4 part strongly")
    expect(text).toContain(
      "holyagent-web-r1 vision 1 Look: person 900, judge 500 (400 points apart)",
    )
    expect(text).toContain("re-evaluate the judge")
    expect(renderAgreement("r", [{ evaluator: "p", compared: 20, strong: [] }])).toContain(
      "20 of 20 cells agree, 0 part strongly",
    )
  })
})

describe("the agreement command", () => {
  const run = async (argv: ReadonlyArray<string>) => {
    const lines: Array<string> = []
    const spy = spyOn(console, "log").mockImplementation((...args: Array<unknown>) => {
      lines.push(args.join(" "))
    })
    try {
      return { code: await Effect.runPromise(agreementCommand(argv)), text: lines.join("\n") }
    } finally {
      spy.mockRestore()
    }
  }

  test("exits 1 when any cell parts strongly and prints the count", async () => {
    await write(
      personFile(FIVE.map((vision) => personVision(vision, 900, "better"))),
      judgeFile(same(500), same(500)),
    )
    const { code, text } = await run(["--rounds", root, "--round", "r"])
    expect(code).toBe(1)
    expect(text).toContain("0 of 20 cells agree, 20 part strongly")
  })

  test("exits 0 when the person and the judge agree", async () => {
    await write(
      personFile(FIVE.map((vision) => personVision(vision, 700, "better"))),
      judgeFile(same(800), same(500)),
    )
    const { code, text } = await run(["--rounds", root, "--round", "r"])
    expect(code).toBe(0)
    expect(text).toContain("20 of 20 cells agree, 0 part strongly")
  })

  test("needs a round name", async () => {
    expect((await Effect.runPromise(Effect.flip(agreementCommand([])))).message).toContain(
      "--round is required",
    )
    expect(
      (await Effect.runPromise(Effect.flip(agreementCommand(["--round", "../x"])))).message,
    ).toContain("--round is required")
  })
})
