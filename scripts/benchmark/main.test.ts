import { expect, test } from "bun:test"
import { parseArgs } from "node:util"

import { RUN_OPTIONS } from "./main.ts"

// Each of these spends on a round when it is on, so a round that names none of them must not.
test("a round reuses the stored baseline and takes no extra builders unless told to", () => {
  const { values } = parseArgs({ args: [], options: RUN_OPTIONS, strict: true })
  expect(values).toMatchObject({ "no-reuse": false, "sonnet-builders": false })
})
