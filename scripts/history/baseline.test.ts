import { describe, expect, test } from "bun:test"
import { readFile } from "node:fs/promises"
import { join } from "node:path"

import { Effect } from "effect"

import { aggregate, fixTargets } from "./aggregate.ts"
import { baselineFiles, HISTORY_DIRECTORY, readBaselines } from "./main.ts"
import { README_FILE, renderReadme } from "./render.ts"
import { DEFINITIONS } from "./schema.ts"

// The committed baselines are data, collected over the network; these tests read them offline and
// check that every derived number follows from the rows beside it, so a hand edit of a row or an
// aggregate, or a change to a definition that leaves old files behind, fails here.
const baselines = await Effect.runPromise(readBaselines(HISTORY_DIRECTORY))

describe("committed baselines", () => {
  test("at least one baseline is committed, and every one decodes strictly", () => {
    expect(baselines.length).toBeGreaterThan(0)
  })

  test.each(baselines.map((entry) => [entry.name, entry.baseline] as const))(
    "%s registers the current metric definitions",
    (_, baseline) => {
      expect(baseline.definitions).toEqual(DEFINITIONS)
    },
  )

  test.each(baselines.map((entry) => [entry.name, entry.baseline] as const))(
    "%s: the aggregates are recomputed from the rows and Intents it commits",
    (_, baseline) => {
      expect(
        aggregate({
          rows: baseline.rows,
          intents: baseline.intents,
          window: baseline.window,
          definitions: baseline.definitions,
          collectedAt: baseline.collectedAt,
        }),
      ).toEqual(baseline.aggregates)
    },
  )

  test.each(baselines.map((entry) => [entry.name, entry.baseline] as const))(
    "%s: every fix follows the pull request its files point to",
    (_, baseline) => {
      const targets = fixTargets(baseline.rows, baseline.definitions)
      for (const row of baseline.rows)
        expect(row.fixOf, `#${row.number}`).toBe(targets.get(row.number) ?? null)
    },
  )

  test("the generated README is what the committed baselines render to", async () => {
    const text = await readFile(join(HISTORY_DIRECTORY, README_FILE), "utf8")
    expect(text).toBe(renderReadme(baselines))
  })

  test("a committed file names no path outside the repository", async () => {
    for (const file of await Effect.runPromise(baselineFiles(HISTORY_DIRECTORY))) {
      const text = await readFile(file, "utf8")
      expect(text, file).not.toMatch(/\/home\/|\/tmp\/|\/Users\/|[A-Z]:\\/)
    }
  })
})
