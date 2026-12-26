import { describe, expect, test } from "bun:test"

import { piPackages } from "@holyagent/core/config/packages.ts"
import { Config } from "@holyagent/core/config/schema.ts"
import { providerEnv, providerSource, routeModel } from "@holyagent/core/pi/provider.ts"
import { Effect, Schema } from "effect"

import { DEFAULT_CONFIG } from "../config/defaults.ts"

const decode = (value: unknown) =>
  Effect.runPromise(Schema.decodeUnknownEffect(Config, { onExcessProperty: "error" })(value))

describe("routeModel", () => {
  test("splits the spec into provider, model and thinking level", () => {
    expect(routeModel(DEFAULT_CONFIG, "Worker.visual")).toEqual({
      key: "Worker.visual",
      provider: "kimi-coding",
      model: "k3.1-pro",
      thinking: "high",
      spec: "kimi-coding/k3.1-pro:high",
    })
  })

  test("an override with an unknown thinking level or an empty model does not decode", async () => {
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
  test("the launcher environment sets the global region", () => {
    expect(providerEnv(DEFAULT_CONFIG)).toEqual({ KIMI_CODE_REGION: "global" })
  })

  test("selecting the provider loads its pinned extension; pi.enable false loads nothing", () => {
    expect(piPackages(DEFAULT_CONFIG)[0]).toBe(providerSource(DEFAULT_CONFIG))
    const off: Config = { ...DEFAULT_CONFIG, pi: { ...DEFAULT_CONFIG.pi, enable: false } }
    expect(piPackages(off)).not.toContain(providerSource(DEFAULT_CONFIG))
  })
})
