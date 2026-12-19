import { Effect } from "effect"

import { sha256 } from "../benchmark/assets.ts"
import { KeyRefused, type RecordInvalid } from "./errors.ts"
import { decodeKey, encodeKey, type Key } from "./schema.ts"

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"

// The same seed gives the same order on every machine: each swap reads four bytes of a hash of the
// seed and the position, with no platform generator involved.
const draw = (seed: string, position: number, bound: number) => {
  const hex = sha256(`${seed}:${position}`).slice(0, 8)
  return Number.parseInt(hex, 16) % bound
}

/**
 * Gives each arm a label (`A`, `B`, ...) by a seeded shuffle, so the labels carry no order of the
 * arms. The same arms and seed always give the same key; a key needs a random seed to be secret.
 */
export const makeKey = (arms: ReadonlyArray<string>, seed: string): Key => {
  const order = [...arms]
  for (let index = order.length - 1; index > 0; index--) {
    const other = draw(seed, index, index + 1)
    const held = order[index] ?? ""
    order[index] = order[other] ?? ""
    order[other] = held
  }
  return {
    schemaVersion: 1,
    seed,
    labels: order.map((arm, index) => ({ label: LETTERS[index] ?? "", arm })),
  }
}

/**
 * A key as sealed: its text, which is kept outside the repository, and the hash the registration
 * holds.
 */
export interface Sealed {
  readonly text: string
  readonly hash: string
}

/** Seals a key: its canonical text and the SHA-256 of that text. */
export const seal = (key: Key): Effect.Effect<Sealed, RecordInvalid> =>
  encodeKey("arms.key.json", key).pipe(Effect.map((text) => ({ text, hash: sha256(text) })))

/**
 * Opens a sealed key. It stays shut until the scores exist, so nobody joins the labels to the arms
 * before the judging is done, and it opens only when its text hashes to what the registration
 * recorded, so a key written after the fact is refused.
 */
export const unseal = (input: {
  readonly text: string
  readonly registeredHash: string
  readonly scoresExist: boolean
}): Effect.Effect<Key, KeyRefused | RecordInvalid> =>
  Effect.gen(function* () {
    if (!input.scoresExist)
      return yield* new KeyRefused({
        detail: "the arm key stays sealed until results/scores.json exists",
      })
    if (sha256(input.text) !== input.registeredHash)
      return yield* new KeyRefused({
        detail: "the arm key does not hash to the keyHash the registration recorded",
      })
    return yield* decodeKey("arms.key.json", input.text)
  })

/** The arm a label stands for in an opened key, or `undefined`. */
export const armOf = (key: Key, label: string): string | undefined =>
  key.labels.find((entry) => entry.label === label)?.arm

/** The label an arm carries in a key, or `undefined`. */
export const labelOf = (key: Key, arm: string): string | undefined =>
  key.labels.find((entry) => entry.arm === arm)?.label
