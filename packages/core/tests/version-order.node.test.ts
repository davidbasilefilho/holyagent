// `node:test`, so `bun test` checks the order on Bun and `mise run test:node` on Node.
import assert from "node:assert/strict"
import { test } from "node:test"

import { matchedVersionOrder } from "../src/platform/index.ts"

const order = (left: string, right: string) => {
  const [a, b] = [left, right].map((text) => /^(\d+)\.(\d+)\.(\d+)(?:-(.+))?$/.exec(text))
  assert.ok(a && b)
  return matchedVersionOrder(a, b)
}

test("matched versions order by semver precedence", () => {
  const ordered = [
    "0.9.0",
    "0.10.0-alpha",
    "0.10.0-alpha.1",
    "0.10.0-alpha.beta",
    "0.10.0-beta.2",
    "0.10.0-beta.11",
    "0.10.0",
    "1.0.0",
  ]
  for (const [at, left] of ordered.entries())
    for (const [other, right] of ordered.entries())
      assert.equal(order(left, right), Math.sign(at - other), `${left} against ${right}`)
})

test("matched versions compare by value with leading zeros and beyond 64 bits", () => {
  assert.equal(order("0.05.0", "0.5.0"), 0)
  assert.equal(order("0.06.0", "0.5.0"), 1)
  assert.equal(order("99999999999999999999.0.0", "1.0.0"), 1)
  assert.equal(order("1.0.0-99999999999999999999999", "1.0.0-2"), 1)
})
