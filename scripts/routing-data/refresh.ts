/**
 * Refreshes the routing dataset (docs/maintain/routing-data-refresh.md): reads each component
 * benchmark from its own publisher and the cost from MyPriors in headless Chromium, computes the
 * index by AA's method, and writes them with the arena.ai boards as six CSVs. Never run by
 * `verify`: it needs the network and Playwright, which is resolved from the environment and is not
 * a dependency.
 *
 * The refresh stops without writing a CSV when a page does not answer 200, a source yields no
 * entries, a record does not decode, or a model that has values in the current CSVs has none in the
 * new ones; a blocked or changed source is never written as `missing`.
 *
 * Usage: bun scripts/routing-data/refresh.ts <workdir> [outdir] workdir a new or empty scratch
 * directory for the page dumps (untrusted downloaded content) outdir where the CSVs go (default
 * pkg/core/src/routing/data)
 */
import { readdir } from "node:fs/promises"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

import { Console, Data, Effect } from "effect"

import type { ArenaDatasetBoard } from "../../pkg/core/src/routing/primary-data.ts"
import { ARENA_BOARDS, type ArenaRow, arenaRows, arenaUrl } from "./arena.ts"
import { cognitionAllLevels, dump, launchBrowser, type Dump } from "./browser.ts"
import { arenaCsv, buildCsv, MYPRIORS_SLUGS, type BuildInputs } from "./build.ts"
import {
  aaVariants,
  cognitionPayload,
  flightText,
  myPriorsCosts,
  scaleAtlas,
  SOURCE_NAMES,
  terminalBenchEntries,
  type MyPriorsCosts,
} from "./extract.ts"
import { checkEntries, checkModelsKept, checkPages, type LoadedPage } from "./guard.ts"

/** The pages the refresh reads. */
export const SOURCES = {
  aaMethod: "https://artificialanalysis.ai/methodology/coding-agents-benchmarking",
  aaIndex: "https://artificialanalysis.ai/agents/coding-agents",
  cognition: "https://cognition.com/frontiercode",
  terminalBench:
    "https://hub.harborframework.com/datasets/terminal-bench/terminal-bench/5?tab=leaderboard&leaderboard=4-1-0",
  scale: "https://labs.scale.com/leaderboard/swe-atlas",
} as const

/** The command line is not `<workdir> [outdir]`, or the scratch directory is not new or empty. */
export class Usage extends Data.TaggedError("Usage")<{ readonly detail: string }> {
  /** The description shown to the user. */
  override get message() {
    return this.detail
  }
}

/** The browser could not be started or a page could not be opened. */
export class FetchError extends Data.TaggedError("FetchError")<{
  readonly source: string
  readonly cause: unknown
}> {
  /** The description shown to the user. */
  override get message() {
    return `${this.source}: ${this.cause instanceof Error ? this.cause.message : String(this.cause)}`
  }
}

/** A file could not be read or written. */
export class FileError extends Data.TaggedError("FileError")<{
  readonly file: string
  readonly cause: unknown
}> {
  /** The description shown to the user. */
  override get message() {
    return `${this.file}: ${this.cause instanceof Error ? this.cause.message : String(this.cause)}`
  }
}

/** The join refused its inputs (a cost page not in subscription mode, a duplicate row). */
export class BuildError extends Data.TaggedError("BuildError")<{ readonly detail: string }> {
  /** The description shown to the user. */
  override get message() {
    return this.detail
  }
}

/** Every page the refresh loads, as dumped. */
export interface Pages {
  readonly method: Dump
  readonly aa: Dump
  readonly cognition: Dump
  readonly terminalBench: Dump
  readonly scale: Dump
  readonly costs: ReadonlyArray<{
    readonly slug: string
    readonly url: string
    readonly page: Dump
  }>
  /** The dataset's answer per arena.ai board, as text. */
  readonly arena: ReadonlyArray<{
    readonly board: ArenaDatasetBoard
    readonly url: string
    readonly page: Dump
  }>
}

const mypriorsUrl = (slug: string): string =>
  `https://www.mypriors.com/models/${slug}?r=general&tab=effort`

const writeFile = (file: string, text: string) =>
  Effect.tryPromise({
    try: () => Bun.write(file, text),
    catch: (cause) => new FileError({ file, cause }),
  })

const saveJson = (dir: string, name: string, value: unknown) =>
  writeFile(join(dir, name), JSON.stringify(value, null, 1))

const readIfPresent = (file: string) =>
  Effect.tryPromise({
    try: async () => {
      const handle = Bun.file(file)
      return (await handle.exists()) ? await handle.text() : undefined
    },
    catch: (cause) => new FileError({ file, cause }),
  })

/**
 * The wait before each MyPriors page. The site refuses pages (403) when its 16 model pages are
 * asked for one right after another.
 */
const MYPRIORS_PAUSE = "20 seconds"

/** The wait before a refused MyPriors page is asked for once more; a second refusal stands. */
const MYPRIORS_RETRY = "60 seconds"

/** Loads a MyPriors page after the pause, and once more, after the longer one, if it is refused. */
export const paced = <E>(visit: Effect.Effect<Dump, E>): Effect.Effect<Dump, E> =>
  visit.pipe(
    Effect.delay(MYPRIORS_PAUSE),
    Effect.flatMap((page) =>
      page.status === 200 ? Effect.succeed(page) : visit.pipe(Effect.delay(MYPRIORS_RETRY)),
    ),
  )

/** The wait before the dataset is asked again for a board it did not answer. */
const ARENA_RETRY = "30 seconds"

/**
 * Asks the dataset for one arena.ai board. It is a JSON address, so it needs no browser. The server
 * may answer 500 or 429 for a board it has not served for a while, so it is asked up to four
 * times.
 */
const fetchBoard = (board: ArenaDatasetBoard) => {
  const url = arenaUrl(board)
  const ask = Effect.tryPromise({
    try: async (): Promise<Dump> => {
      const reply = await fetch(url)
      return { status: reply.status, error: null, text: await reply.text(), html: "", jsonUrls: [] }
    },
    catch: (cause) => new FetchError({ source: url, cause }),
  })
  const again = (page: Dump, left: number): typeof ask =>
    page.status === 200 || left === 0
      ? Effect.succeed(page)
      : ask.pipe(
          Effect.delay(ARENA_RETRY),
          Effect.flatMap((next) => again(next, left - 1)),
        )
  return ask.pipe(
    Effect.flatMap((page) => again(page, 3)),
    Effect.map((page) => ({ board, url, page })),
  )
}

/** Loads every page in headless Chromium and saves each page's text, and the JSON URLs, to `work`. */
export const fetchPages = (work: string) =>
  Effect.scoped(
    Effect.gen(function* () {
      const browser = yield* Effect.acquireRelease(
        Effect.tryPromise({
          try: launchBrowser,
          catch: (cause) => new FetchError({ source: "Chromium", cause }),
        }),
        (launched) => Effect.tryPromise(() => launched.close()).pipe(Effect.ignore),
      )
      const jsonUrls: Record<string, ReadonlyArray<string>> = {}
      const load = (name: string, url: string, waitMs: number, textFile: string | undefined) =>
        Effect.gen(function* () {
          const page = yield* Effect.tryPromise({
            try: () => dump(browser, url, waitMs),
            catch: (cause) => new FetchError({ source: url, cause }),
          })
          jsonUrls[name] = page.jsonUrls
          if (textFile !== undefined) yield* writeFile(join(work, textFile), page.text)
          return page
        })

      const method = yield* load("aa-method", SOURCES.aaMethod, 4000, "aa-meth-coding.txt")
      const aa = yield* load("aa-index", SOURCES.aaIndex, 5000, undefined)
      const cognition = yield* load("cognition", SOURCES.cognition, 6000, undefined)
      // The visible "All reasoning levels" table is for checking the payload by eye; a click that
      // fails does not stop the refresh.
      yield* Effect.tryPromise(() => cognitionAllLevels(browser, SOURCES.cognition)).pipe(
        Effect.flatMap((text) => writeFile(join(work, "cog-lb-all.txt"), text)),
        Effect.catch((error) =>
          Console.error(
            `warning: the "All reasoning levels" table was not saved (${error.message}); compare the payload with the page by hand`,
          ),
        ),
      )
      const terminalBench = yield* load("terminal-bench", SOURCES.terminalBench, 8000, undefined)
      const scale = yield* load("scale", SOURCES.scale, 8000, undefined)
      const costs = yield* Effect.forEach(MYPRIORS_SLUGS, (slug) => {
        const url = mypriorsUrl(slug)
        return paced(load(`mypriors-${slug}`, url, 5000, `mp/mp-${slug}.txt`)).pipe(
          Effect.map((page) => ({ slug, url, page })),
        )
      })
      const arena = yield* Effect.forEach(ARENA_BOARDS, fetchBoard)
      yield* saveJson(work, "json-urls.json", jsonUrls)
      return { method, aa, cognition, terminalBench, scale, costs, arena } satisfies Pages
    }),
  )

/** What a refresh wrote. */
export interface Summary {
  readonly out: string
  readonly terminalBenchEntries: number
  readonly aaVariants: number
  readonly myPriorsPages: number
  readonly unmatched: ReadonlyArray<string>
}

/**
 * Extracts, checks and joins the loaded pages and writes the six CSVs into `dirs.out`. Nothing is
 * written to `dirs.out` unless every check passes: each page answered 200, each source yielded
 * entries, every record decoded, the join accepted the inputs, and every model that has a value in
 * the CSVs already in `dirs.out` still has one. The extracted records go to `dirs.work`.
 */
export const refreshFrom = (
  pages: Pages,
  dirs: { readonly work: string; readonly out: string },
  retrieved: string,
) =>
  Effect.gen(function* () {
    const page = (source: string, url: string, loaded: Dump): LoadedPage => ({
      source,
      url,
      status: loaded.status,
      error: loaded.error,
    })
    yield* checkPages([
      page("AA methodology page", SOURCES.aaMethod, pages.method),
      page(SOURCE_NAMES.aa, SOURCES.aaIndex, pages.aa),
      page(SOURCE_NAMES.cognition, SOURCES.cognition, pages.cognition),
      page(SOURCE_NAMES.terminalBench, SOURCES.terminalBench, pages.terminalBench),
      page(SOURCE_NAMES.scale, SOURCES.scale, pages.scale),
      ...pages.costs.map(({ slug, url, page: loaded }) =>
        page(`${SOURCE_NAMES.myPriors} ${slug}`, url, loaded),
      ),
      ...pages.arena.map(({ board, url, page: loaded }) =>
        page(`${SOURCE_NAMES.arena} ${board}`, url, loaded),
      ),
    ])

    const aa = yield* aaVariants(yield* flightText(SOURCE_NAMES.aa, pages.aa.html))
    yield* saveJson(dirs.work, "aa.variants.json", aa)
    yield* checkEntries(SOURCE_NAMES.aa, aa.length)

    const cognition = yield* cognitionPayload(
      yield* flightText(SOURCE_NAMES.cognition, pages.cognition.html),
    )
    yield* saveJson(dirs.work, "cog-lb.payload.json", cognition)
    yield* checkEntries(SOURCE_NAMES.cognition, Object.keys(cognition.data).length)

    const terminalBench = yield* terminalBenchEntries(
      yield* flightText(SOURCE_NAMES.terminalBench, pages.terminalBench.html),
    )
    yield* saveJson(dirs.work, "tb41.rows.json", terminalBench)
    yield* checkEntries(SOURCE_NAMES.terminalBench, terminalBench.length)

    const scale = yield* scaleAtlas(yield* flightText(SOURCE_NAMES.scale, pages.scale.html))
    yield* saveJson(dirs.work, "scale-atlas.variants.json", scale.tabs)
    yield* checkEntries(`${SOURCE_NAMES.scale}, QnA tab`, scale.qna.entries.length)

    const costs: Array<MyPriorsCosts> = []
    for (const { slug, url, page: loaded } of pages.costs)
      costs.push(yield* myPriorsCosts(slug, url, loaded.status, loaded.html, loaded.text))
    yield* saveJson(dirs.work, "mp/costs.json", costs)
    yield* checkEntries(
      SOURCE_NAMES.myPriors,
      costs.reduce((sum, { rows }) => sum + rows.length, 0),
    )

    const arena: Array<ArenaRow> = []
    for (const { board, page: loaded } of pages.arena) {
      const rows = yield* arenaRows(board, loaded.text)
      yield* checkEntries(`${SOURCE_NAMES.arena} ${board}`, rows.length)
      arena.push(...rows)
    }
    yield* saveJson(dirs.work, "arena.rows.json", arena)

    const inputs: BuildInputs = { aa, cognition, terminalBench, scale: scale.qna, costs, retrieved }
    const built = yield* Effect.try({
      try: () => buildCsv(inputs),
      catch: (cause) =>
        new BuildError({ detail: cause instanceof Error ? cause.message : String(cause) }),
    })
    yield* saveJson(dirs.work, "aa-target-rows.json", built.aaTargetRows)
    const boards = arenaCsv(arena, retrieved)

    yield* checkModelsKept(
      {
        components: yield* readIfPresent(join(dirs.out, "components.csv")),
        aaComponents: yield* readIfPresent(join(dirs.out, "aa-components.csv")),
        cost: yield* readIfPresent(join(dirs.out, "cost.csv")),
        arena: yield* readIfPresent(join(dirs.out, "arena.csv")),
      },
      { ...built, arena: boards },
    )

    yield* writeFile(join(dirs.out, "components.csv"), built.components)
    yield* writeFile(join(dirs.out, "aa-components.csv"), built.aaComponents)
    yield* writeFile(join(dirs.out, "index.csv"), built.index)
    yield* writeFile(join(dirs.out, "cost.csv"), built.cost)
    yield* writeFile(join(dirs.out, "joined.csv"), built.joined)
    yield* writeFile(join(dirs.out, "arena.csv"), boards)
    return {
      out: dirs.out,
      terminalBenchEntries: terminalBench.length,
      aaVariants: aa.length,
      myPriorsPages: costs.length,
      unmatched: built.unmatched,
    } satisfies Summary
  })

/** The step `execute` takes from the outside: loading the pages. */
export interface Steps {
  readonly fetch: (work: string) => Effect.Effect<Pages, FetchError | FileError>
}

const DEFAULT_OUT = join(dirname(fileURLToPath(import.meta.url)), "../../pkg/core/src/routing/data")

/**
 * Runs `<workdir> [outdir]`: loads the pages into the new or empty `workdir`, then
 * {@link refreshFrom} writes the CSVs to `outdir`.
 */
export const execute = (args: ReadonlyArray<string>, steps: Steps = { fetch: fetchPages }) =>
  Effect.gen(function* () {
    const [workArg, outArg, ...extra] = args
    if (workArg === undefined || extra.length > 0)
      return yield* new Usage({
        detail: "usage: bun scripts/routing-data/refresh.ts <workdir> [outdir]",
      })
    const work = resolve(workArg)
    const out = resolve(outArg ?? DEFAULT_OUT)
    const present = yield* Effect.tryPromise({
      try: () => readdir(work).catch(() => []),
      catch: (cause) => new FileError({ file: work, cause }),
    })
    if (present.length > 0)
      return yield* new Usage({
        detail: `${work} is not empty: dumps of untrusted pages go in their own new directory`,
      })
    const retrieved = yield* Effect.sync(() => new Date().toISOString().slice(0, 10))
    const pages = yield* steps.fetch(work)
    const summary = yield* refreshFrom(pages, { work, out }, retrieved)
    yield* Console.log(`retrieved ${retrieved}; CSVs written to ${summary.out}`)
    yield* Console.log(
      `Terminal-Bench entries ${summary.terminalBenchEntries} (compare with "N entries" under the table), AA variants ${summary.aaVariants}, MyPriors pages ${summary.myPriorsPages}`,
    )
    for (const row of summary.unmatched)
      yield* Console.log(
        `unmatched, not written (add its spelling to MODELS if it is a target): ${row}`,
      )
    yield* Console.log(
      "Next: check the CSVs by hand and update docs/reference/routing-evidence.md (docs/maintain/routing-data-refresh.md, step 9).",
    )
  })

/** Runs `execute`, prints a failure and sets a failing exit code. */
export const main = (args: ReadonlyArray<string>, steps?: Steps) =>
  execute(args, steps).pipe(
    Effect.catch((error) =>
      Console.error(`error: ${error._tag}: ${error.message}`).pipe(
        Effect.andThen(
          Effect.sync(() => {
            process.exitCode = error._tag === "Usage" ? 2 : 1
          }),
        ),
      ),
    ),
  )

if (import.meta.main) await Effect.runPromise(main(Bun.argv.slice(2)))
