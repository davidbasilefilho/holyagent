/**
 * The checks that stop a refresh from turning a blocked or changed source into `missing` cells
 * (docs/maintain/routing-data-refresh.md, "If a source blocks or changes"). A `missing` cell says
 * the publisher has no such row; a page that did not load, a table that came back empty and a model
 * that vanished from a table say nothing about the publisher, so each one fails the refresh before
 * any CSV is written.
 */
import { Data, Effect } from "effect"

import { parseCsv } from "../../pkg/core/src/routing/primary-data.ts"

/** A source did not answer, answered nothing, or no longer has a model the dataset has rows for. */
export class SourceIncomplete extends Data.TaggedError("SourceIncomplete")<{
  readonly source: string
  readonly detail: string
}> {
  /** The description shown to the user. */
  override get message() {
    return `${this.source}: ${this.detail}`
  }
}

/** A page the refresh loaded: what it is called in messages, its URL and how the load ended. */
export interface LoadedPage {
  readonly source: string
  readonly url: string
  readonly status: number | null
  readonly error: string | null
}

/**
 * Fails, naming every page, when a page did not answer with HTTP status 200. Only the dump of such
 * a page is kept, in the scratch directory.
 */
export const checkPages = (
  pages: ReadonlyArray<LoadedPage>,
): Effect.Effect<void, SourceIncomplete> => {
  const bad = pages.filter(({ status }) => status !== 200)
  if (bad.length === 0) return Effect.void
  return Effect.fail(
    new SourceIncomplete({
      source: bad.map(({ source }) => source).join("; "),
      detail: bad
        .map(
          ({ url, status, error }) =>
            `${url} answered ${status === null ? "no status" : `status ${status}`}${error === null ? "" : ` (${error})`}, not 200`,
        )
        .join("; ")
        .concat(": the source is blocked or has moved, and nothing was written"),
    }),
  )
}

/** Fails when a source that was read yielded no entries at all. */
export const checkEntries = (
  source: string,
  count: number,
): Effect.Effect<void, SourceIncomplete> =>
  count > 0
    ? Effect.void
    : Effect.fail(
        new SourceIncomplete({
          source,
          detail:
            "yielded no entries: the page changed or was served without its data, and nothing was written",
        }),
      )

/**
 * The rows of a CSV file's text that hold a value, as `model|part` keys (`part` is the benchmark,
 * or empty).
 */
const holders = (text: string, valueColumn: string, partColumn: string | undefined) =>
  new Set(
    parseCsv(text)
      .filter((row) => row[valueColumn] !== "missing")
      .map((row) => `${row.model}|${partColumn === undefined ? "" : row[partColumn]}`),
  )

/** The CSV files a refresh is about to replace, as text; a file that does not exist is absent. */
export interface Previous {
  readonly components?: string | undefined
  readonly aaComponents?: string | undefined
  readonly cost?: string | undefined
  readonly arena?: string | undefined
}

/**
 * Fails when a model that has a value in the current CSVs (a publisher's or AA's score per
 * benchmark, a cost, or an arena.ai score per board) has none in the new ones: its source renamed
 * it, dropped it or came back incomplete. A source that really dropped a model is accepted by
 * building into a new `outdir`.
 */
export const checkModelsKept = (
  previous: Previous,
  next: {
    readonly components: string
    readonly aaComponents: string
    readonly cost: string
    readonly arena: string
  },
): Effect.Effect<void, SourceIncomplete> => {
  const lost: Array<string> = []
  const compare = (
    kind: string,
    before: string | undefined,
    after: string,
    valueColumn: string,
    partColumn: string | undefined,
  ) => {
    if (before === undefined) return
    const kept = holders(after, valueColumn, partColumn)
    for (const key of holders(before, valueColumn, partColumn)) {
      if (kept.has(key)) continue
      const [model = "", part = ""] = key.split("|")
      lost.push(`${kind} of ${model}${part === "" ? "" : ` (${part})`}`)
    }
  }
  compare("score", previous.components, next.components, "score", "benchmark")
  compare("AA score", previous.aaComponents, next.aaComponents, "score", "benchmark")
  compare("cost", previous.cost, next.cost, "subscription_cost_usd", undefined)
  compare("arena.ai score", previous.arena, next.arena, "score", "board")
  if (lost.length === 0) return Effect.void
  return Effect.fail(
    new SourceIncomplete({
      source: "the current CSVs",
      detail: `the refresh has no ${lost.join("; no ")}, which the current CSVs have: the source renamed or dropped the model, or came back incomplete, and nothing was written`,
    }),
  )
}
