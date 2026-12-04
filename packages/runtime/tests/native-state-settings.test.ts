import { describe, expect, test } from "bun:test"

import { Effect } from "effect"

import { executeNative } from "../src/native/catalog.ts"

// A denied change never reaches the context, so none is needed to show the refusal.
const never = {} as Parameters<typeof executeNative>[0]

describe("the native state settings tools", () => {
  test.each([
    ["state mode", { mode: "work" }],
    ["state branch", { branch: "team/state" }],
  ])(
    "%s refuses a change, which edits git config without a native approval contract",
    async (command, input) => {
      const exit = await Effect.runPromiseExit(executeNative(never, command, input))

      expect(exit._tag).toBe("Failure")
      expect(String(exit)).toContain("NativeDenied")
    },
  )
})
