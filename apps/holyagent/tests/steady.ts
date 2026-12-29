import { readdir, readFile } from "node:fs/promises"
import { join } from "node:path"

/** What every file below `folder` says, by its path in it. */
export const filesIn = async (folder: string): Promise<Record<string, string>> => {
  const entries = await readdir(folder, { recursive: true, withFileTypes: true }).catch(() => [])
  const files = entries
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name).slice(folder.length + 1))
    .toSorted()
  return Object.fromEntries(
    await Promise.all(
      files.map(async (name) => [name, await readFile(join(folder, name), "utf8")] as const),
    ),
  )
}

/** The ids of records in a text. */
export const ID = /\b(?:intent|assignment|note|aim)-([0-9a-z]{9}-[0-9a-z]{4}|[0-9a-z]{4,8})\b/g

/** Puts equal names in place of what is another at each run: ids, times and hashes. */
export const steady = (value: unknown, ids: ReadonlyArray<string>) => {
  let text = JSON.stringify(value)
  for (const [i, id] of ids.entries()) text = text.replaceAll(id, `id${i}`)
  return JSON.parse(
    text
      .replaceAll(/[0-9a-z]{9}-[0-9a-z]{4}\b/g, "<id>")
      .replaceAll(/\d{4}-\d\d-\d\dT[\d:]+\.\d{3}Z/g, "<time>")
      .replaceAll(/\d{4}-\d\d-\d\d \d\d:\d\d UTC/g, "<now>")
      .replaceAll(/\d{4}-\d\d-\d\d \d\d:\d\d\b/g, "<time>")
      .replaceAll(/\b[0-9a-f]{40}\b/g, "<hash>")
      // The approval of a hillclimb, whose record has its times.
      .replaceAll(/(\\"hash\\": \\")[0-9a-f]{64}/g, "$1<hash>")
      .replaceAll(/(commit|head): (?:[0-9a-f]{7}|\\"[0-9a-f]{7}\\")(?=\\n)/g, "$1: <hash>"),
  ) as unknown
}

/** A definition of a hillclimb with every part that one can have. */
export const CLIMB = `# Fast search

## Name

fast-search

## Use when

the search is slow

## Objective

Make the search fast

## Criteria

- p95 of /search falls
  - kind: metric
  - checks: k1

## Additions

- no test fails
  - why: guardrail
  - kind: check
  - checks: k1

## Checks

- k1: the time of a search
  - how: command
  - command: bun bench

## Levers

- the index

## Stop

- no gain: 3
- ceiling: two hours

## Record

bench/search.md
`
