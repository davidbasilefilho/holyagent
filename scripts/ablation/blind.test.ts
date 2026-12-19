import { describe, expect, test } from "bun:test"

import { Effect } from "effect"

import { sha256 } from "../benchmark/assets.ts"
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

  test("the seal is the hash of the key's text, and the text holds the seed that makes it unguessable", async () => {
    const sealed = await Effect.runPromise(seal(makeKey(ARMS, "a-long-random-seed")))
    expect(sealed.hash).toBe(sha256(sealed.text))
    expect(sealed.text).toContain("a-long-random-seed")
  })
})

describe("the sealed key", () => {
  const sealedKey = Effect.runPromise(seal(makeKey(ARMS, "seed-1")))

  test("stays shut while no scores exist, even with the right text", async () => {
    const { text, hash } = await sealedKey
    const refused = await Effect.runPromise(
      Effect.flip(unseal({ text, registeredHash: hash, scoresExist: false })),
    )
    expect(refused._tag).toBe("KeyRefused")
  })

  test("opens once the scores exist and the text hashes as registered", async () => {
    const { text, hash } = await sealedKey
    const key = await Effect.runPromise(unseal({ text, registeredHash: hash, scoresExist: true }))
    expect(key).toEqual(makeKey(ARMS, "seed-1"))
  })

  test("refuses a key whose text is not the registered one, even after the scores exist", async () => {
    const { hash } = await sealedKey
    const other = await Effect.runPromise(seal(makeKey(ARMS, "seed-2")))
    const refused = await Effect.runPromise(
      Effect.flip(unseal({ text: other.text, registeredHash: hash, scoresExist: true })),
    )
    expect(refused._tag).toBe("KeyRefused")
  })
})
