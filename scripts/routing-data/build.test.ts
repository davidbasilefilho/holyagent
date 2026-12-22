import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { Effect, Fiber } from "effect"
import { TestClock } from "effect/testing"

import { AA_BENCHMARKS, parseCsv } from "../../packages/core/src/routing/primary-data.ts"
import type { Dump } from "./browser.ts"
import { buildCsv, type BuildInputs } from "./build.ts"
import {
  aaVariants,
  balanced,
  cognitionPayload,
  flightText,
  myPriorsCosts,
  scaleAtlas,
  SOURCE_NAMES,
  terminalBenchEntries,
} from "./extract.ts"
import { execute, paced, refreshFrom, SOURCES, type Pages } from "./refresh.ts"

const flightPage = (...payloads: ReadonlyArray<string>): string =>
  payloads
    .map((payload) => `<script>self.__next_f.push([1,${JSON.stringify(payload)}])</script>`)
    .join("")

const run = <A, E>(effect: Effect.Effect<A, E>): Promise<A> => Effect.runPromise(effect)
const fails = <A, E>(effect: Effect.Effect<A, E>): Promise<E> =>
  Effect.runPromise(Effect.flip(effect))

const tbEntry = {
  id: "e1",
  rank: 3,
  metadata: {
    model_display: { label: "Sonnet 5.5" },
    agent_display: { label: "Claude Code" },
    reasoning_effort: "max",
  },
  metrics: { accuracy: 63.94 },
}

/** AA's variant of Sonnet 5.5 at max, as its page embeds it. */
const aaVariant = {
  id: "v1",
  displayLabel: "Claude Code - Claude Sonnet 5.5 (Max)",
  indexScore: 0.5633,
  evals: [
    { evaluationDatasetSlug: "FrontierCode 2.0", mean: { reward: 0.3909 } },
    { evaluationDatasetSlug: "SWE-Atlas-QnA", mean: { reward: 0.6425 } },
    { evaluationDatasetSlug: "Terminal-Bench v4", mean: { reward: 0.6566 } },
  ],
}

describe("the extractors read each source's embedded data", () => {
  test("flightText joins and unescapes the chunks of a rendered page", async () => {
    expect(await run(flightText("test", flightPage('{"a":"x', 'y"}')))).toBe('{"a":"xy"}')
  })

  test("balanced skips braces inside strings", () => {
    expect(balanced('x {"a":"}{","b":[1,{"c":2}]} tail', 2)).toBe('{"a":"}{","b":[1,{"c":2}]}')
    expect(balanced('{"open":', 0)).toBeUndefined()
  })

  test("the four leaderboards' records are found in their flight text", async () => {
    const flight = await run(
      flightText(
        "test",
        flightPage(
          `noise {"payload":{"models":["m"],"harness":{"m":"Claude Code"},"data":{}}} noise`,
          `{"rows":[${JSON.stringify({ ...tbEntry, extra: { kept: true } })}]}`,
          `"variants":[{"key":"qna","label":"QnA","entries":[]},{"key":"overall","entries":[{"model":"x","score":null}]}]`,
          `{"agents":[${JSON.stringify(aaVariant)}]}`,
        ),
      ),
    )
    expect((await run(cognitionPayload(flight))).harness).toEqual({ m: "Claude Code" })
    expect(await run(terminalBenchEntries(flight))).toEqual([{ ...tbEntry, extra: { kept: true } }])
    const atlas = await run(scaleAtlas(flight))
    expect(atlas.tabs.map(({ key }) => key)).toEqual(["qna", "overall"])
    expect(atlas.qna.entries).toEqual([])
    expect((await run(aaVariants(flight))).map(({ id }) => id)).toEqual(["v1"])
  })
})

describe("a record that does not fit its schema fails the extraction and names the source", () => {
  const flightOf = (payload: string) => run(flightText("test", flightPage(payload)))

  test("Cognition: a renamed score field", async () => {
    const flight = await flightOf(
      `{"payload":{"models":[],"harness":{"m":"Codex"},"data":{"m":{"max":{"main":{"score_new":0.4,"correct":0.5}}}}}}`,
    )
    const error = await fails(cognitionPayload(flight))
    expect(error._tag).toBe("SourceDecodeError")
    expect(error.message).toContain(SOURCE_NAMES.cognition)
    expect(error.message).toContain("new_score")
  })

  test("Cognition: the payload is gone", async () => {
    const error = await fails(cognitionPayload(await flightOf("{}")))
    expect(error.message).toContain(SOURCE_NAMES.cognition)
  })

  test("Terminal-Bench: an entry without its model label", async () => {
    const broken = {
      ...tbEntry,
      metadata: { ...tbEntry.metadata, model_display: { name: "Sonnet 5.5" } },
    }
    const error = await fails(
      terminalBenchEntries(await flightOf(`{"rows":[${JSON.stringify(broken)}]}`)),
    )
    expect(error._tag).toBe("SourceDecodeError")
    expect(error.message).toContain(SOURCE_NAMES.terminalBench)
    expect(error.message).toContain("label")
  })

  test("Terminal-Bench: an accuracy that is a string", async () => {
    const broken = { ...tbEntry, metrics: { accuracy: "63.94" } }
    const error = await fails(
      terminalBenchEntries(await flightOf(`{"rows":[${JSON.stringify(broken)}]}`)),
    )
    expect(error.message).toContain(SOURCE_NAMES.terminalBench)
  })

  test("Scale: a QnA entry without a score, and a page without a QnA tab", async () => {
    const entry = await fails(
      scaleAtlas(
        await flightOf(
          `"variants":[{"key":"qna","label":"QnA","entries":[{"model":"m","rank":1}]}]`,
        ),
      ),
    )
    expect(entry.message).toContain(SOURCE_NAMES.scale)
    expect(entry.message).toContain("score")
    const tab = await fails(
      scaleAtlas(await flightOf(`"variants":[{"key":"overall","label":"All","entries":[]}]`)),
    )
    expect(tab.message).toContain(SOURCE_NAMES.scale)
    expect(tab.message).toContain("QnA")
  })

  test("AA: a variant whose index is a string", async () => {
    const error = await fails(
      aaVariants(await flightOf(`{"id":"v1","displayLabel":"x","indexScore":"0.5"}`)),
    )
    expect(error.message).toContain(SOURCE_NAMES.aa)
    expect(error.message).toContain("indexScore")
  })

  test("AA: a variant whose component has no reward field", async () => {
    const broken = { ...aaVariant, evals: [{ ...aaVariant.evals[0], mean: { score: 0.4 } }] }
    const error = await fails(aaVariants(await flightOf(JSON.stringify(broken))))
    expect(error.message).toContain(SOURCE_NAMES.aa)
    expect(error.message).toContain("reward")
  })

  test("MyPriors: a cost that is not a number", async () => {
    const html = flightPage(
      `{"costBasis":"subscription"}{"id":"m@max","modelId":"m","name":"n","effort":"max","score":1,"costUsd":.`,
    )
    const error = await fails(myPriorsCosts("m", "https://example.com", 200, html, ""))
    expect(error.message).toContain(SOURCE_NAMES.myPriors)
    expect(error.message).toContain("costUsd")
  })
})

const inputs: BuildInputs = {
  cognition: {
    harness: { "Claude Sonnet 5.5": "Claude Code" },
    data: {
      "Claude Sonnet 5.5": {
        low: { main: { new_score: 0.1, correct: 0.2 } },
        max: { main: { new_score: 0.42, correct: 0.5 } },
      },
    },
  },
  terminalBench: [
    {
      id: "e1",
      rank: 1,
      metadata: {
        model_display: { label: "Sonnet 5.5" },
        agent_display: { label: "Claude Code" },
        reasoning_effort: "max",
      },
      metrics: { accuracy: 60 },
    },
  ],
  scale: {
    key: "qna",
    label: "QnA",
    entries: [{ model: "Claude Sonnet 5.5 (Claude Code) max", score: 75, rank: 1 }],
  },
  aa: [aaVariant],
  costs: [
    {
      slug: "claude-sonnet-5.5",
      url: "https://www.mypriors.com/models/claude-sonnet-5.5?r=general&tab=effort",
      status: 200,
      costBasis: "subscription",
      rows: [{ effort: "max", score: 1, costUsd: 0.0152061234 }],
      visible: [],
    },
  ],
  retrieved: "2026-12-10",
}

describe("buildCsv applies AA's method to the publishers' numbers", () => {
  const built = buildCsv(inputs)
  const index = parseCsv(built.index)
  const sonnet = (effort: string) =>
    index.find(
      (row) => row.harness === "Claude Code" && row.model === "Sonnet 5.5" && row.effort === effort,
    )

  test("the index is the mean of the three components, only where all three exist", () => {
    expect(sonnet("max")).toMatchObject({ computed_index: "59", aa_published: "56.33" })
    expect(sonnet("low")).toMatchObject({
      computed_index: "none",
      aa_published: "not published",
      components_missing: "Terminal-Bench 4.1; SWE-Atlas-QnA (SWE Atlas v1.1 QnA lane)",
    })
  })

  test("a value no source has is missing, never filled in from another effort or model", () => {
    const rows = parseCsv(built.components)
    const missing = rows.filter((row) => row.score === "missing")
    expect(missing.length).toBeGreaterThan(0)
    for (const row of rows) expect(row.source_url).toMatch(/^https:\/\//)
    expect(
      rows.find(
        (row) =>
          row.model === "Sonnet 5.5" &&
          row.effort === "medium" &&
          row.benchmark === "FrontierCode 2.0",
      ),
    ).toMatchObject({ score: "missing" })
  })

  test("AA's component scores go to their own file, never among the publishers' rows", () => {
    const rows = parseCsv(built.aaComponents)
    expect(rows.map(({ benchmark, score }) => [benchmark, score])).toEqual([
      [AA_BENCHMARKS.frontierCode, "39.09"],
      [AA_BENCHMARKS.terminalBench, "65.66"],
      [AA_BENCHMARKS.sweAtlasQna, "64.25"],
    ])
    for (const row of rows)
      expect(row).toMatchObject({
        harness: "Claude Code",
        model: "Sonnet 5.5",
        effort: "max",
        source_url: SOURCES.aaIndex,
        retrieved: "2026-12-10",
      })
    for (const row of parseCsv(built.components))
      expect(row.source_url).not.toContain("artificialanalysis")
  })

  test("an AA variant with other components than the index's three is refused", () => {
    const evals = [
      ...aaVariant.evals.slice(1),
      { evaluationDatasetSlug: "FrontierCode 3.0", mean: { reward: 0.4 } },
    ]
    expect(() => buildCsv({ ...inputs, aa: [{ ...aaVariant, evals }] })).toThrow("FrontierCode 3.0")
  })

  test("two AA variants for one harness, model and effort are refused", () => {
    expect(() => buildCsv({ ...inputs, aa: [aaVariant, { ...aaVariant, id: "v2" }] })).toThrow(
      "two variants",
    )
  })

  test("Opus 5.6 and Sonnet 5.6 are read under each source's spelling", () => {
    const built = buildCsv({
      ...inputs,
      cognition: {
        harness: { "Claude Opus 5.6": "Claude Code", "Claude Sonnet 5.6": "Claude Code" },
        data: {
          "Claude Opus 5.6": { low: { main: { new_score: 0.56, correct: 0.6 } } },
          "Claude Sonnet 5.6": { low: { main: { new_score: 0.42, correct: 0.5 } } },
        },
      },
      aa: [
        { ...aaVariant, displayLabel: "Claude Code - Claude Opus 5.6 (Low, Default Fallback)" },
        { ...aaVariant, id: "v2", displayLabel: "Claude Code - Claude Sonnet 5.6 (Low)" },
      ],
      costs: ["claude-opus-5.6", "claude-sonnet-5.6"].map((slug) => ({
        ...inputs.costs[0]!,
        slug,
        rows: [{ effort: "low", score: 1, costUsd: 0.01 }],
      })),
    })
    for (const model of ["Opus 5.6", "Sonnet 5.6"]) {
      const lowOf = (text: string) =>
        parseCsv(text).filter((row) => row.model === model && row.effort === "low")
      expect(lowOf(built.components)[0]?.score, model).not.toBe("missing")
      expect(lowOf(built.aaComponents), model).toHaveLength(3)
      expect(lowOf(built.cost)[0]?.subscription_cost_usd, model).toBe("0.01")
    }
  })

  test("the join keeps the cost to six significant digits and divides only where both exist", () => {
    const joined = parseCsv(built.joined)
    const row = (effort: string) =>
      joined.find((candidate) => candidate.model === "Sonnet 5.5" && candidate.effort === effort)
    expect(row("max")).toMatchObject({ cost: "0.0152061", points_per_dollar: "3880" })
    expect(row("low")).toMatchObject({ cost: "missing", points_per_dollar: "none" })
  })

  test("a MyPriors page that is not in subscription mode is refused", () => {
    expect(() =>
      buildCsv({ ...inputs, costs: [{ ...inputs.costs[0]!, costBasis: "api" }] }),
    ).toThrow("not subscription")
  })

  test("two rows for one harness, model, effort and benchmark are refused, not overwritten", () => {
    const entry = inputs.terminalBench[0]!
    expect(() =>
      buildCsv({ ...inputs, terminalBench: [entry, { ...entry, id: "e2", rank: 2 }] }),
    ).toThrow("two rows")
  })

  test("a row from a covered harness that no target matches is reported, not dropped silently", () => {
    const entry = inputs.terminalBench[0]!
    const built = buildCsv({
      ...inputs,
      terminalBench: [
        entry,
        {
          ...entry,
          id: "e9",
          metadata: { ...entry.metadata, model_display: { label: "Sonnet 9" } },
        },
        {
          ...entry,
          id: "e10",
          metadata: {
            ...entry.metadata,
            model_display: { label: "Other" },
            agent_display: { label: "Some Other Agent" },
          },
        },
      ],
      scale: {
        ...inputs.scale,
        entries: [
          ...inputs.scale.entries,
          { model: "Claude Sonnet 9 (Claude Code) max", score: 1, rank: 2 },
          { model: "Claude Sonnet 9 (Other Agent) max", score: 1, rank: 3 },
          { model: "Claude Sonnet 9 (Claude Code)", score: 1, rank: 4 },
        ],
      },
    })
    expect(built.unmatched).toEqual([
      'Terminal-Bench 4.1: "Sonnet 9" / Claude Code / max (entry id e9) matches no target model',
      'SWE-Atlas-QnA: "Claude Sonnet 9 (Claude Code) max" matches no target model',
      'SWE-Atlas-QnA: "Claude Sonnet 9 (Claude Code)" matches no target model',
    ])
  })
})

/** A page that answered `status` with `html` as its flight data. */
const page = (html: string, status: number | null = 200): Dump => ({
  status,
  error: status === null ? "net::ERR_FAILED" : null,
  text: "",
  html,
  jsonUrls: [],
})

const goodPages = (): Pages => ({
  method: page(""),
  aa: page(flightPage(`{"agents":[${JSON.stringify(aaVariant)}]}`)),
  cognition: page(
    flightPage(
      `{"payload":{"models":["Claude Sonnet 5.5"],"harness":{"Claude Sonnet 5.5":"Claude Code"},"data":{"Claude Sonnet 5.5":{"max":{"main":{"new_score":0.42,"correct":0.5}}}}}}`,
    ),
  ),
  terminalBench: page(flightPage(`{"rows":[${JSON.stringify(tbEntry)}]}`)),
  scale: page(
    flightPage(
      `"variants":[{"key":"qna","label":"QnA","entries":[{"model":"Claude Sonnet 5.5 (Claude Code) max","score":75,"rank":1}]}]`,
    ),
  ),
  costs: [
    {
      slug: "claude-sonnet-5.5",
      url: "https://www.mypriors.com/models/claude-sonnet-5.5?r=general&tab=effort",
      page: page(
        flightPage(
          `{"costBasis":"subscription"}{"id":"claude-sonnet-5.5@max","modelId":"claude-sonnet-5.5","name":"Max","effort":"max","score":1,"costUsd":0.0152061234}`,
        ),
      ),
    },
  ],
})

describe("a MyPriors page is asked for slowly, and once more when it is refused", () => {
  /** Runs `paced` over pages that answer `statuses` in turn; `visits` is read after each wait. */
  const visitsAfter = (
    statuses: ReadonlyArray<number>,
    waits: ReadonlyArray<`${number} seconds`>,
  ) =>
    run(
      Effect.gen(function* () {
        let visits = 0
        const fiber = yield* paced(Effect.sync(() => page("", statuses[visits++] ?? 500))).pipe(
          Effect.forkChild,
        )
        const seen: Array<number> = []
        for (const wait of waits) {
          yield* TestClock.adjust(wait)
          seen.push(visits)
        }
        return { seen, status: (yield* Fiber.join(fiber)).status }
      }).pipe(Effect.provide(TestClock.layer())),
    )

  test("a page that answers is asked for once, after the pause", async () => {
    expect(await visitsAfter([200], ["19 seconds", "1 seconds", "90 seconds"])).toEqual({
      seen: [0, 1, 1],
      status: 200,
    })
  })

  test("a refused page is asked for once more after a longer wait", async () => {
    expect(await visitsAfter([403, 200], ["20 seconds", "59 seconds", "1 seconds"])).toEqual({
      seen: [1, 1, 2],
      status: 200,
    })
  })

  test("a second refusal stands", async () => {
    expect(await visitsAfter([403, 403, 200], ["20 seconds", "60 seconds", "90 seconds"])).toEqual({
      seen: [1, 2, 2],
      status: 403,
    })
  })
})

describe("a refresh that cannot trust a source stops and writes no CSV", () => {
  let work: string
  let out: string
  const written = () => readdirSync(out).toSorted()
  const files = ["aa-components.csv", "components.csv", "cost.csv", "index.csv", "joined.csv"]

  beforeEach(() => {
    const root = mkdtempSync(join(tmpdir(), "holyagent-routing-refresh-"))
    work = join(root, "work")
    out = join(root, "out")
    mkdirSync(work)
    mkdirSync(out)
  })
  afterEach(() => rmSync(join(work, ".."), { recursive: true, force: true }))

  const refresh = (pages: Pages) => refreshFrom(pages, { work, out }, "2026-12-10")

  test("good pages write the five CSVs", async () => {
    const summary = await run(refresh(goodPages()))
    expect(written()).toEqual(files)
    expect(summary).toMatchObject({ terminalBenchEntries: 1, aaVariants: 1, unmatched: [] })
    expect(await Bun.file(join(work, "tb41.rows.json")).json()).toHaveLength(1)
  })

  test("a page that does not answer 200 fails the refresh, whichever page it is", async () => {
    for (const [name, pages] of [
      ["Scale", { ...goodPages(), scale: page("", 403) }],
      ["Terminal-Bench", { ...goodPages(), terminalBench: page("", null) }],
      [
        "MyPriors",
        {
          ...goodPages(),
          costs: [{ ...goodPages().costs[0]!, page: page("", 500) }],
        },
      ],
    ] as const) {
      const error = await fails(refresh(pages))
      expect(error._tag, name).toBe("SourceIncomplete")
      expect(error.message, name).toContain("not 200")
      expect(written(), name).toEqual([])
    }
    const error = await fails(refresh({ ...goodPages(), scale: page("", 403) }))
    expect(error.message).toContain(SOURCES.scale)
    expect(error.message).toContain("status 403")
  })

  test("a source that yields no entries fails the refresh", async () => {
    for (const [name, pages, expected] of [
      [
        "Terminal-Bench",
        { ...goodPages(), terminalBench: page(flightPage(`{"rows":[]}`)) },
        SOURCE_NAMES.terminalBench,
      ],
      [
        "Scale",
        {
          ...goodPages(),
          scale: page(flightPage(`"variants":[{"key":"qna","label":"QnA","entries":[]}]`)),
        },
        SOURCE_NAMES.scale,
      ],
      [
        "Cognition",
        {
          ...goodPages(),
          cognition: page(flightPage(`{"payload":{"models":[],"harness":{},"data":{}}}`)),
        },
        SOURCE_NAMES.cognition,
      ],
      ["AA", { ...goodPages(), aa: page(flightPage(`{"agents":[]}`)) }, SOURCE_NAMES.aa],
      [
        "MyPriors",
        {
          ...goodPages(),
          costs: [
            { ...goodPages().costs[0]!, page: page(flightPage(`{"costBasis":"subscription"}`)) },
          ],
        },
        SOURCE_NAMES.myPriors,
      ],
    ] as const) {
      const error = await fails(refresh(pages))
      expect(error._tag, name).toBe("SourceIncomplete")
      expect(error.message, name).toContain(expected)
      expect(error.message, name).toContain("no entries")
      expect(written(), name).toEqual([])
    }
  })

  test("a record that does not decode fails the refresh and names its source", async () => {
    const error = await fails(
      refresh({
        ...goodPages(),
        terminalBench: page(
          flightPage(
            `{"rows":[${JSON.stringify({ ...tbEntry, metrics: { accuracy: "63.94" } })}]}`,
          ),
        ),
      }),
    )
    expect(error._tag).toBe("SourceDecodeError")
    expect(error.message).toContain(SOURCE_NAMES.terminalBench)
    expect(written()).toEqual([])
  })

  test("a model with values in the current CSVs that has none in the new ones fails the refresh", async () => {
    await run(refresh(goodPages()))
    const before = await Promise.all(files.map((name) => Bun.file(join(out, name)).text()))
    // Terminal-Bench renames the model: the page still has entries, but none for Sonnet 5.5.
    const renamed = {
      ...tbEntry,
      metadata: { ...tbEntry.metadata, model_display: { label: "Sonnet 5.6" } },
    }
    const error = await fails(
      refresh({
        ...goodPages(),
        terminalBench: page(flightPage(`{"rows":[${JSON.stringify(renamed)}]}`)),
      }),
    )
    expect(error._tag).toBe("SourceIncomplete")
    expect(error.message).toContain("score of Sonnet 5.5 (Terminal-Bench 4.1)")
    expect(await Promise.all(files.map((name) => Bun.file(join(out, name)).text()))).toEqual(before)
  })

  test("a model AA no longer runs fails the refresh, since estimates rest on its scores", async () => {
    await run(refresh(goodPages()))
    const other = { ...aaVariant, displayLabel: "Claude Code - Claude Opus 5.5 (Max)" }
    const error = await fails(
      refresh({ ...goodPages(), aa: page(flightPage(`{"agents":[${JSON.stringify(other)}]}`)) }),
    )
    expect(error.message).toContain(`AA score of Sonnet 5.5 (${AA_BENCHMARKS.sweAtlasQna})`)
  })

  test("a model whose cost vanishes fails the refresh too", async () => {
    await run(refresh(goodPages()))
    const costless = {
      ...goodPages().costs[0]!,
      page: page(
        flightPage(
          `{"costBasis":"subscription"}{"id":"claude-sonnet-5.5@max","modelId":"claude-sonnet-5.5","name":"Max","effort":"max","score":1,"costUsd":"$undefined"}`,
        ),
      ),
    }
    const error = await fails(refresh({ ...goodPages(), costs: [costless] }))
    expect(error.message).toContain("cost of Sonnet 5.5")
  })

  test("execute loads into a new scratch directory and refuses one that is not empty", async () => {
    await Bun.write(join(work, "old.txt"), "x")
    const error = await fails(execute([work, out], { fetch: () => Effect.succeed(goodPages()) }))
    expect(error._tag).toBe("Usage")
    expect(existsSync(join(out, "components.csv"))).toBe(false)
    const fresh = join(work, "..", "fresh")
    await run(execute([fresh, out], { fetch: () => Effect.succeed(goodPages()) }))
    expect(written()).toEqual(files)
  })
})
