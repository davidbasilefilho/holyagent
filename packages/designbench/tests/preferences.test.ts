import { afterEach, describe, expect, test } from "bun:test"

import { hideInvalidFrom, setHideInvalid } from "../src/lib/preferences.ts"

/** A storage with the one method the preference reads. */
const storageOf = (value: string | null) => ({ getItem: () => value })

describe("the hide-invalid-rounds preference", () => {
  test("is on for a visitor who never touched the switch", () => {
    expect(hideInvalidFrom(storageOf(null))).toBe(true)
  })

  test("is on when the storage cannot be read", () => {
    expect(hideInvalidFrom(undefined)).toBe(true)
    expect(
      hideInvalidFrom({
        getItem: () => {
          throw new Error("blocked")
        },
      }),
    ).toBe(true)
  })

  test("a saved choice wins, whichever way it went", () => {
    expect(hideInvalidFrom(storageOf("0"))).toBe(false)
    expect(hideInvalidFrom(storageOf("1"))).toBe(true)
  })
})

describe("saving the preference", () => {
  const saved = new Map<string, string>()
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage")
  afterEach(() => {
    if (original === undefined) Reflect.deleteProperty(globalThis, "localStorage")
    else Object.defineProperty(globalThis, "localStorage", original)
    saved.clear()
  })

  test("turning the switch off is remembered as off, not as unset", () => {
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: {
        getItem: (key: string) => saved.get(key) ?? null,
        setItem: (key: string, value: string) => void saved.set(key, value),
      },
    })
    setHideInvalid(false)
    expect(hideInvalidFrom(localStorage)).toBe(false)
    setHideInvalid(true)
    expect(hideInvalidFrom(localStorage)).toBe(true)
  })
})
