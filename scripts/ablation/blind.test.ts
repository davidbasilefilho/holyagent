import { describe, expect, test } from "bun:test"

import { Effect } from "effect"

import { armOf, labelOf, makeKey, seal, unseal } from "./blind.ts"

const ARMS = ["full", "domain-only", "minimal"]

describe("blinding", () => {
  test("the same seed gives the same labels and another seed can give another order", () => {
    expect(makeKey(ARMS, "seed-1")).toEqual(makeKey(ARMS, "seed-1"))
    const orders = new Set(
      Array.from({ length: 24 }, (_, index) =>
        makeKey(ARMS, `seed-${index}`)
          .labels.map((entry) => entry.arm)
          .join(),
      ),
    )
    expect(orders.size).toBeGreaterThan(2)
  })

  test("each arm gets one label, A upward", () => {
    const key = makeKey(ARMS, "seed-1")
    expect(key.labels.map((entry) => entry.label)).toEqual(["A", "B", "C"])
    expect(key.labels.map((entry) => entry.arm).toSorted()).toEqual([...ARMS].toSorted())
    for (const arm of ARMS) expect(armOf(key, labelOf(key, arm) ?? "")).toBe(arm)
  })
})

describe("the sealed key", () => {
  test("stays shut while no scores exist, even with the right text", async () => {
    const { text, hash } = await Effect.runPromise(seal(makeKey(ARMS, "seed-1")))
    const refused = await Effect.runPromise(
      Effect.flip(unseal({ text, registeredHash: hash, scoresExist: false })),
    )
    expect(refused._tag).toBe("KeyRefused")
  })
})
