import { describe, test } from "bun:test"

import { Effect } from "effect"

import { verifyPiStandaloneDistribution } from "../src/distribution.ts"
import { REPOSITORY } from "../src/files.ts"

describe("the Pi standalone skills package", () => {
  test("is a build the distribution check accepts", async () => {
    await Effect.runPromise(verifyPiStandaloneDistribution(REPOSITORY))
  })
})
