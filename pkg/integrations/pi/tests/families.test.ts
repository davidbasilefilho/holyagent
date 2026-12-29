import { describe, expect, test } from "bun:test"

import { activePiFamily } from "../src/families.ts"

describe("the instruction family of the active model", () => {
  test.each([
    [{ provider: "minimax", id: "MiniMax-M4" }, "minimax-m4"],
    [{ provider: "minimax", id: "MiniMax-M3.1-Flash" }, "minimax-m4"],
    [{ provider: "opencode-go", id: "minimax-m4" }, "minimax-m4"],
    [{ provider: "opencode-go", id: "minimax-m3.1-flash" }, "minimax-m4"],
    [{ provider: "zai", id: "glm-5.4" }, "glm-5.4"],
    [{ provider: "zai", id: "glm-5.3-flash" }, "glm-5.4"],
    [{ provider: "opencode-go", id: "glm-5.4" }, "glm-5.4"],
    [{ provider: "opencode-go", id: "kimi-k3.1" }, undefined],
    [{ provider: "kimi-coding", id: "k3.1-pro" }, undefined],
    [{ provider: "kimi-coding", id: "k3.2-flash" }, undefined],
    [{ provider: "openai-codex", id: "gpt-6.2-sol" }, "gpt-6.3"],
    [{ provider: "openai-codex", id: "gpt-6.3-astra" }, "gpt-6.3"],
    [{ provider: "openai-codex", id: "gpt-6.1-terra" }, "gpt-6"],
  ] as const)("%o selects %s", (model, family) => {
    expect(activePiFamily(model, undefined)).toBe(family)
  })

  test("a model of another provider ignores the Codex fallback", () => {
    expect(activePiFamily({ provider: "zai", id: "glm-5.4" }, "gpt-6")).toBe("glm-5.4")
  })
})
