import { describe, expect, test } from "bun:test"

import { Effect } from "effect"

import { decodeBaseline, encodeBaseline } from "./schema.ts"
import type { Baseline } from "./schema.ts"
import { aBaseline, anIntent, aRow, at } from "./testing.ts"

const decode = (value: unknown) =>
  Effect.runPromise(Effect.flip(decodeBaseline("baseline.json", JSON.stringify(value))))

const accepted = (baseline: Baseline) =>
  Effect.runPromise(decodeBaseline("baseline.json", encodeBaseline(baseline)))

const rows = [aRow(1, { intentId: "i1" }), aRow(2, { mergedAt: at(3) })]
const baseline = aBaseline(rows, [anIntent("i1", { recordedPulls: 1 })])

type Path = ReadonlyArray<string | number>

/** The baseline as JSON with the value at `path` set, or removed when it is `undefined`. */
const changed = (path: Path, value: unknown) => {
  const copy = structuredClone(baseline) as unknown
  let node = copy as Record<string | number, unknown>
  for (const key of path.slice(0, -1)) node = node[key] as Record<string | number, unknown>
  const last = path.at(-1) ?? ""
  if (value === undefined) delete node[last]
  else node[last] = value
  return copy
}

describe("baseline file", () => {
  test("a baseline decodes from the text it is stored as", async () => {
    expect(await accepted(baseline)).toEqual(baseline)
  })

  test("an unknown field is refused at the top, in a row, in the definitions, in the aggregates and in an Intent", async () => {
    const cases = {
      top: ["note"],
      row: ["rows", 0, "estimated"],
      definitions: ["definitions", "extra"],
      aggregates: ["aggregates", "before", "speed", "guess"],
      intent: ["intents", 0, "name"],
    } as const
    for (const [where, path] of Object.entries(cases)) {
      const error = await decode(changed(path, 1))
      expect(error.message, where).toContain("baseline.json")
      expect(error.message, where).toMatch(/Unexpected|excess|unknown/i)
    }
  })

  test("a missing value must be written as null, never left out", async () => {
    const error = await decode(changed(["rows", 0, "firstCommitAt"], undefined))
    expect(error.message).toContain("firstCommitAt")
  })

  test("a pull request number may not appear twice", async () => {
    const error = await decode({ ...baseline, rows: [aRow(1), aRow(1, { mergedAt: at(2) })] })
    expect(error.message).toContain("appears twice")
  })

  test("rows must go by merge time", async () => {
    const error = await decode({ ...baseline, rows: [aRow(1, { mergedAt: at(3) }), aRow(2)] })
    expect(error.message).toContain("out of order")
  })

  test("a pull request of another base, or merged before the window, is refused", async () => {
    expect((await decode({ ...baseline, rows: [aRow(1, { base: "main" })] })).message).toContain(
      "not merged into dev",
    )
    expect(
      (await decode({ ...baseline, rows: [aRow(1, { mergedAt: "2026-11-01T00:00:00Z" })] }))
        .message,
    ).toContain("not merged into dev since")
  })

  test("a row may only name an Intent the file lists", async () => {
    const error = await decode({ ...baseline, rows: [aRow(1, { intentId: "ghost" })] })
    expect(error.message).toContain("Intent the file does not list")
  })

  test("a time must be to the second in UTC", async () => {
    const error = await decode({ ...baseline, collectedAt: "2026-12-31T00:00:00.123Z" })
    expect(error.message).toContain("collectedAt")
  })
})
