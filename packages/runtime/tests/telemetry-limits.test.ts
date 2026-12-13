import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, rm, truncate, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { Effect } from "effect"

import {
  MAX_FILE_BYTES,
  MAX_MACHINES,
  MAX_RUN_FILES,
  MAX_TOTAL_BYTES,
  treeProblem,
  withinTotal,
} from "../src/telemetry/limits.ts"
import { loadRecords } from "../src/telemetry/load.ts"
import { statusOf } from "../src/telemetry/repository.ts"

const listing = (...sizes: ReadonlyArray<number>) =>
  sizes
    .map(
      (size, index) =>
        `100644 blob ${"a".repeat(40)} ${String(size).padStart(7)}\tevents/x/${index}.jsonl\0`,
    )
    .join("")

test("files are taken in order while they fit the total, and the rest is left out with a warning", () => {
  const sizes = new Map([
    ["a", MAX_TOTAL_BYTES / 2],
    ["b", MAX_TOTAL_BYTES / 2],
    ["c", 1],
  ])
  const found = withinTotal(["a", "b", "c"], (name) => sizes.get(name) ?? 0)
  expect(found.kept).toEqual(["a", "b"])
  expect(found.warnings).toHaveLength(1)
  expect(found.warnings[0]).toContain("1 run files")
  expect(withinTotal(["a"], () => 5).warnings).toEqual([])
})

test("a remote's events folder over the byte or file limit is a problem, and one within them is not", () => {
  expect(treeProblem(listing(10, 20, 30))).toBeUndefined()
  expect(treeProblem(listing(MAX_TOTAL_BYTES, 1))).toContain("bytes")
  const many = Array.from({ length: MAX_RUN_FILES + MAX_MACHINES + 1 }, () => 1)
  expect(treeProblem(listing(...many))).toContain("files")
  expect(treeProblem("")).toBeUndefined()
})

describe("the total of run file bytes a reader loads, over a real folder", () => {
  let folder: string
  const id = "0123456789ab"
  const first = `${JSON.stringify({ at: "2026-02-01T10:00:00.000Z", command: "status", ms: 3, exit: 0, version: "0.4.6" })}\n`

  beforeEach(async () => {
    folder = await mkdtemp(join(tmpdir(), "holyagent-total-"))
    await mkdir(join(folder, "events", id), { recursive: true })
    // As many run files of the largest size as fit the total, and one more. They are sparse: they
    // have their size without taking the space. The first holds a record before its empty tail.
    const count = MAX_TOTAL_BYTES / MAX_FILE_BYTES + 1
    for (let index = 0; index < count; index += 1) {
      const file = join(folder, "events", id, `2026-02-${String(index + 1).padStart(2, "0")}.jsonl`)
      await writeFile(file, index === 0 ? first : "")
      await truncate(file, MAX_FILE_BYTES)
    }
  })
  afterEach(() => rm(folder, { recursive: true, force: true }))

  const left = `1 run files beyond the total of ${MAX_TOTAL_BYTES} bytes were skipped`

  test("the report's reader loads files up to the total and leaves the rest out with a warning", async () => {
    const loaded = await Effect.runPromise(loadRecords(folder))
    expect(loaded.records.map(({ command }) => command)).toEqual(["status"])
    expect(loaded.warnings).toEqual([left])
  }, 60_000)

  test("the status counts files up to the total and says what it left out", async () => {
    const env = { HOME: folder, HOLYAGENT_TELEMETRY: "on" }
    const status = await Effect.runPromise(statusOf(folder, env))
    expect(status.runs).toBe(1)
    expect(status.warnings).toEqual([left])
  }, 60_000)
})
