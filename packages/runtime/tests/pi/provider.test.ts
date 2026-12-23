import { describe, expect, test } from "bun:test"

import { piPackages } from "@holyagent/core/config/packages.ts"
import { piPackageSource } from "@holyagent/core/config/pi-packages.ts"
import { Config, PiProvider } from "@holyagent/core/config/schema.ts"
import { RoleTask } from "@holyagent/core/domain/route.ts"
import {
  providerEnv,
  PROVIDERS,
  providerSource,
  routedModels,
  routeModel,
} from "@holyagent/core/pi/provider.ts"
import { Effect, Schema } from "effect"

import { DEFAULT_CONFIG } from "../config/defaults.ts"

const decode = (value: unknown) =>
  Effect.runPromise(Schema.decodeUnknownEffect(Config, { onExcessProperty: "error" })(value))

/**
 * The decided routing of Intent 0.3.0 pi 5/10, as the `--model` values Pi takes, with the rows that
 * ran at max lowered to high by the ceiling at xhigh (Pi maps only high and max for Kimi).
 */
const DECIDED: Readonly<Record<string, string>> = {
  root: "kimi-coding/k3.1-pro:high",
  "Worker.implementation": "kimi-coding/kimi-for-coding:high",
  "Worker.debugging": "kimi-coding/kimi-for-coding:high",
  "Worker.integration": "kimi-coding/kimi-for-coding:high",
  "Reviewer.code": "kimi-coding/kimi-for-coding:high",
  "Reviewer.security": "kimi-coding/kimi-for-coding:high",
  "Reviewer.testing": "kimi-coding/kimi-for-coding:high",
  "Reviewer.artifact": "kimi-coding/k3.1-pro:high",
  "Worker.mechanical": "kimi-coding/kimi-for-coding:high",
  "Worker.validation": "kimi-coding/kimi-for-coding:high",
  "Worker.operations": "kimi-coding/kimi-for-coding:high",
  "Explorer.map": "kimi-coding/kimi-for-coding:high",
  "Explorer.lookup": "kimi-coding/kimi-for-coding:high",
  "Explorer.trace": "kimi-coding/kimi-for-coding:high",
  "Librarian.lookup": "kimi-coding/kimi-for-coding:high",
  "Librarian.research": "kimi-coding/k3.1-pro:high",
  "Reviewer.audit": "kimi-coding/kimi-for-coding:high",
  "Worker.visual": "kimi-coding/k3.1-pro:high",
  "Reviewer.visual": "kimi-coding/k3.1-pro:high",
}

describe("routeModel", () => {
  test("maps the root and each of the 18 specialists as the decided routing says", () => {
    const keys = ["root", ...RoleTask.literals] as const
    expect(keys).toHaveLength(19)
    expect(
      Object.fromEntries(keys.map((key) => [key, routeModel(DEFAULT_CONFIG, key).spec])),
    ).toEqual(DECIDED)
  })

  test("splits the spec into provider, model and thinking level", () => {
    expect(routeModel(DEFAULT_CONFIG, "Worker.visual")).toEqual({
      key: "Worker.visual",
      provider: "kimi-coding",
      model: "k3.1-pro",
      thinking: "high",
      spec: "kimi-coding/k3.1-pro:high",
    })
  })

  test("follows a per-role override and leaves the other rows alone", async () => {
    const config = await decode({
      pi: { routes: { "Worker.debugging": { model: "k3.1-pro", thinking: "high" } } },
    })
    expect(routeModel(config, "Worker.debugging").spec).toBe("kimi-coding/k3.1-pro:high")
    expect(routeModel(config, "Worker.implementation").spec).toBe(
      "kimi-coding/kimi-for-coding:high",
    )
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

  test("routedModels lists every row once, the root first", () => {
    const rows = routedModels(DEFAULT_CONFIG)
    expect(rows[0]?.key).toBe("root")
    expect(rows.map(({ key }) => String(key)).sort()).toEqual(["root", ...RoleTask.literals].sort())
    expect(rows.map(({ spec }) => spec).sort()).toEqual(Object.values(DECIDED).sort())
  })
})

describe("the provider profile", () => {
  test("Kimi for Coding (global) is the default of the five providers the config accepts", () => {
    const all: Array<string> = [
      "kimi-coding-global",
      "openai-codex",
      "minimax",
      "zai",
      "opencode-go",
    ]
    expect(PiProvider.literals.map(String)).toEqual(all)
    expect(Object.keys(PROVIDERS)).toEqual(all)
    expect(DEFAULT_CONFIG.pi.provider).toBe("kimi-coding-global")
  })

  test("the launcher environment sets the global region", () => {
    expect(providerEnv(DEFAULT_CONFIG)).toEqual({ KIMI_CODE_REGION: "global" })
  })

  test("the extension is at the range the package table holds, written as the prefix of its line", () => {
    expect(providerSource(DEFAULT_CONFIG)).toBe(piPackageSource("pi-provider-kimi-code"))
    expect(providerSource(DEFAULT_CONFIG)).not.toContain("^")
  })

  test("selecting the provider loads its pinned extension; pi.enable false loads nothing", () => {
    expect(piPackages(DEFAULT_CONFIG)[0]).toBe(providerSource(DEFAULT_CONFIG))
    const off: Config = { ...DEFAULT_CONFIG, pi: { ...DEFAULT_CONFIG.pi, enable: false } }
    expect(piPackages(off)).not.toContain(providerSource(DEFAULT_CONFIG))
  })
})
