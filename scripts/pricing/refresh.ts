/**
 * Refreshes the API price table (docs/maintain/pricing-refresh.md): reads each provider's own
 * pricing page, checks it and writes `packages/core/src/pricing/data/api-prices.csv`. Never run by
 * `verify`: it needs the network.
 *
 * The refresh refuses a page that is not the provider's own pricing page, and stops without writing
 * when a page does not answer 200, a page yields no rows or changed shape, or a model that has a
 * price in the current CSV has none in the new one; a blocked or changed page is never written as
 * `missing`.
 *
 * Usage: bun scripts/pricing/refresh.ts <workdir> [outdir] workdir a new or empty scratch directory
 * for the page dumps (untrusted downloaded content) outdir where api-prices.csv goes (default
 * packages/core/src/pricing/data)
 */
import { readdir } from "node:fs/promises"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

import { Console, Data, Effect } from "effect"

import {
  decodePriceRows,
  encodePriceRows,
  isPrimarySource,
  PRICE_PAGES,
  PROVIDERS,
  type PriceRow,
  type Provider,
} from "../../packages/core/src/pricing/prices.ts"
import { READERS } from "./extract.ts"

/** The command line is not `<workdir> [outdir]`, or the scratch directory is not new or empty. */
export class Usage extends Data.TaggedError("Usage")<{ readonly detail: string }> {
  /** The description shown to the user. */
  override get message() {
    return this.detail
  }
}

/** A page is not the provider's own pricing page, or a request ended on another page. */
export class NonPrimarySource extends Data.TaggedError("NonPrimarySource")<{
  readonly provider: string
  readonly url: string
}> {
  /** The description shown to the user. */
  override get message() {
    return `${this.url} is not ${this.provider}'s own pricing page (${PRICE_PAGES[this.provider as Provider] ?? "no such provider"}); prices come only from the vendor's page`
  }
}

/** A page could not be fetched. */
export class FetchError extends Data.TaggedError("FetchError")<{
  readonly url: string
  readonly cause: unknown
}> {
  /** The description shown to the user. */
  override get message() {
    return `${this.url}: ${this.cause instanceof Error ? this.cause.message : String(this.cause)}`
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

/** A page did not answer 200, or a model that had a price has none in the new table. */
export class SourceIncomplete extends Data.TaggedError("SourceIncomplete")<{
  readonly detail: string
}> {
  /** The description shown to the user. */
  override get message() {
    return this.detail
  }
}

/** A page the refresh loaded: its provider, the page's URL, how the load ended and its text. */
export interface LoadedPage {
  readonly provider: Provider
  readonly url: string
  readonly status: number | null
  readonly text: string
}

/** The part of a fetch response the refresh reads. */
export interface Reply {
  readonly status: number
  readonly url: string
  readonly text: () => Promise<string>
}

/** How a page is fetched; `fetch` by default, a fake in the tests. */
export type Fetcher = (url: string) => Promise<Reply>

const writeFile = (file: string, text: string) =>
  Effect.tryPromise({
    try: () => Bun.write(file, text),
    catch: (cause) => new FileError({ file, cause }),
  })

const readIfPresent = (file: string) =>
  Effect.tryPromise({
    try: async () => {
      const handle = Bun.file(file)
      return (await handle.exists()) ? await handle.text() : undefined
    },
    catch: (cause) => new FileError({ file, cause }),
  })

/** The Markdown rendering of a vendor page: the same page at the same address plus `.md`. */
const markdownUrl = (page: string): string => `${page}.md`

const ownFetch: Fetcher = (url) =>
  fetch(url, { headers: { accept: "text/markdown" } }).then((response) => ({
    status: response.status,
    url: response.url,
    text: () => response.text(),
  }))

/**
 * Fetches each provider's own pricing page and saves its text in `work`. A response that ends on
 * any other address (a redirect to another host or page) is refused.
 */
export const fetchPages = (work: string, fetcher: Fetcher = ownFetch) =>
  Effect.forEach(PROVIDERS, (provider) =>
    Effect.gen(function* () {
      const page = PRICE_PAGES[provider]
      const url = markdownUrl(page)
      const reply = yield* Effect.tryPromise({
        try: () => fetcher(url),
        catch: (cause) => new FetchError({ url, cause }),
      })
      if (reply.url !== url) return yield* new NonPrimarySource({ provider, url: reply.url })
      const text = yield* Effect.tryPromise({
        try: () => reply.text(),
        catch: (cause) => new FetchError({ url, cause }),
      })
      yield* writeFile(join(work, `${provider}.md`), text)
      return { provider, url: page, status: reply.status, text } satisfies LoadedPage
    }),
  )

const modelsOf = (rows: ReadonlyArray<PriceRow>): ReadonlySet<string> =>
  new Set(
    rows
      .filter((row) =>
        [row.input, row.output, row.cacheRead].some((price) => typeof price === "number"),
      )
      .map((row) => `${row.provider} ${row.model} ${row.tier}`),
  )

/** What a refresh wrote. */
export interface Summary {
  readonly out: string
  readonly rows: number
  readonly byProvider: Readonly<Record<Provider, number>>
}

/**
 * Reads, checks and writes the table from the loaded pages. Nothing is written unless every check
 * passes: each page is its provider's own pricing page (and each provider has one), answered 200,
 * read into rows, and every model that has a price in the `api-prices.csv` already in `outdir`
 * still has one.
 */
export const refreshFrom = (pages: ReadonlyArray<LoadedPage>, out: string, retrieved: string) =>
  Effect.gen(function* () {
    for (const page of pages)
      if (!isPrimarySource(page.provider, page.url))
        return yield* new NonPrimarySource({ provider: page.provider, url: page.url })
    const missing = PROVIDERS.filter(
      (provider) => !pages.some((page) => page.provider === provider),
    )
    if (missing.length > 0)
      return yield* new SourceIncomplete({
        detail: `no page was loaded for ${missing.join(", ")}`,
      })
    const bad = pages.filter(({ status }) => status !== 200)
    if (bad.length > 0)
      return yield* new SourceIncomplete({
        detail: `${bad
          .map(
            ({ url, status }) =>
              `${url} answered ${status === null ? "no status" : `status ${status}`}, not 200`,
          )
          .join("; ")}: the source is blocked or has moved, and nothing was written`,
      })

    const rows: Array<PriceRow> = []
    for (const provider of PROVIDERS) {
      const page = pages.find((candidate) => candidate.provider === provider)
      if (page === undefined) continue
      const read = yield* READERS[provider](page.text, retrieved)
      if (read.length === 0)
        return yield* new SourceIncomplete({
          detail: `${page.url} yielded no rows: the page changed or was served without its data, and nothing was written`,
        })
      rows.push(...read)
    }
    const text = encodePriceRows(rows)
    // The CSV the refresh writes must read back through the same decoder the code loads it with.
    yield* decodePriceRows(text)

    const file = join(out, "api-prices.csv")
    const previous = yield* readIfPresent(file)
    if (previous !== undefined) {
      const kept = modelsOf(rows)
      const lost = [...modelsOf(yield* decodePriceRows(previous))].filter((key) => !kept.has(key))
      if (lost.length > 0)
        return yield* new SourceIncomplete({
          detail: `a model that has a price in ${file} has none in the new table (${lost.join(", ")}): its page renamed or dropped it, or came back incomplete; build into a new outdir to accept a model a vendor really dropped, and nothing was written`,
        })
    }
    yield* writeFile(file, text)
    return {
      out,
      rows: rows.length,
      byProvider: Object.fromEntries(
        PROVIDERS.map((provider) => [
          provider,
          rows.filter((row) => row.provider === provider).length,
        ]),
      ) as Record<Provider, number>,
    } satisfies Summary
  })

/** The step `execute` takes from the outside: loading the pages. */
export interface Steps {
  readonly fetch: (
    work: string,
  ) => Effect.Effect<ReadonlyArray<LoadedPage>, FetchError | FileError | NonPrimarySource>
}

const DEFAULT_OUT = join(
  dirname(fileURLToPath(import.meta.url)),
  "../../packages/core/src/pricing/data",
)

/**
 * Runs `<workdir> [outdir]`: loads the pages into the new or empty `workdir`, then
 * {@link refreshFrom}.
 */
export const execute = (args: ReadonlyArray<string>, steps: Steps = { fetch: fetchPages }) =>
  Effect.gen(function* () {
    const [workArg, outArg, ...extra] = args
    if (workArg === undefined || extra.length > 0)
      return yield* new Usage({
        detail: "usage: bun scripts/pricing/refresh.ts <workdir> [outdir]",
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
    const summary = yield* refreshFrom(pages, out, retrieved)
    yield* Console.log(
      `retrieved ${retrieved}; ${summary.rows} rows written to ${summary.out}/api-prices.csv`,
    )
    yield* Console.log(
      PROVIDERS.map((provider) => `${provider} ${summary.byProvider[provider]}`).join(", "),
    )
    yield* Console.log(
      "Next: check the CSV against the pages by hand (docs/maintain/pricing-refresh.md, step 3).",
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
