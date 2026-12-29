import { describe, expect, test } from "bun:test"

import { piPackages } from "@holyagent/core/config/packages.ts"
import { Config } from "@holyagent/core/config/schema.ts"
import { providerSource, routeModel } from "@holyagent/core/pi/provider.ts"
import { Effect, Schema } from "effect"

import { DEFAULT_CONFIG } from "../config/defaults.ts"

const decode = (value: unknown) =>
  Effect.runPromise(Schema.decodeUnknownEffect(Config, { onExcessProperty: "error" })(value))

describe("a route override", () => {
  test("with an unknown thinking level or an empty model does not decode", async () => {
    for (const routes of [
      { root: { thinking: "ultra" } },
      { root: { model: "" } },
      { "Worker.unknown": { model: "x" } },
    ]) {
      await expect(decode({ pi: { routes } })).rejects.toThrow()
    }
  })
})

describe("the provider profile", () => {
  test("selecting the provider loads its pinned extension; pi.enable false loads nothing", () => {
    expect(piPackages(DEFAULT_CONFIG)[0]).toBe(providerSource(DEFAULT_CONFIG))
    const off: Config = { ...DEFAULT_CONFIG, pi: { ...DEFAULT_CONFIG.pi, enable: false } }
    expect(piPackages(off)).not.toContain(providerSource(DEFAULT_CONFIG))
  })
})

describe("Pi policy routes", () => {
  test("uses the row provider for a mixed route and screen conversion", async () => {
    const config = await decode({
      pi: {
        provider: "kimi-coding-global",
        routes: { "Explorer.map": { provider: "openai-codex" } },
      },
    })
    expect(routeModel(config, "Explorer.map").spec).toBe("openai-codex/gpt-6.3-astra:medium")
    expect(routeModel(config, "Explorer.map", { screen: true }).spec).toBe(
      "openai-codex/gpt-6.3-astra:medium",
    )
    expect(routeModel(config, "root").provider).toBe("kimi-coding")
  })

  test("the fast profile never changes the root and honors row overrides", async () => {
    const normal = await decode({ pi: { provider: "openai-codex" } })
    const fast = await decode({ pi: { provider: "openai-codex", profile: "fast" } })
    const overridden = await decode({
      pi: {
        provider: "openai-codex",
        profile: "fast",
        routes: { root: { model: "gpt-6.1-sol", thinking: "medium" } },
      },
    })
    expect(routeModel(normal, "root").model).toBe("gpt-6.3-astra")
    expect(routeModel(fast, "root").model).toBe("gpt-6.3-astra")
    expect(routeModel(fast, "root").spec).toBe(routeModel(normal, "root").spec)
    expect(routeModel(overridden, "root").spec).toBe("openai-codex/gpt-6.1-sol:medium")
  })
})
