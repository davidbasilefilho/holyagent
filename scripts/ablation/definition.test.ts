import { describe, expect, test } from "bun:test"
import { readFile } from "node:fs/promises"
import { join } from "node:path"

import { Effect } from "effect"

import { parseDefinition } from "../../packages/core/src/domain/hillclimb-definition.ts"
import { REPOSITORY_ROOT } from "../benchmark/assets.ts"

const definition = Effect.runPromise(
  Effect.promise(() =>
    readFile(join(REPOSITORY_ROOT, "benchmark", "instructions-hillclimb.md"), "utf8"),
  ).pipe(Effect.flatMap(parseDefinition)),
)

describe("the umbrella hillclimb definition", () => {
  test("parses as a saved hillclimb that records under benchmark/ablation", async () => {
    const found = await definition
    expect(found.name).toBe("instructions")
    expect(found.record).toBe("benchmark/ablation")
  })
})
