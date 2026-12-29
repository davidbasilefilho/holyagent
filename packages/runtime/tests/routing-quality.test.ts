import { describe, expect, test } from "bun:test"

import {
  Config,
  PROVIDER_ROUTES,
  PiProvider,
  type Thinking,
} from "@holyagent/core/config/schema.ts"
import { RoleTask } from "@holyagent/core/domain/route.ts"
import { FAST_PROFILES } from "@holyagent/core/pi/fast.ts"
import { enabledProviderRoute, rootModelSettings, routeModel } from "@holyagent/core/pi/provider.ts"
import { THINKING_RANK } from "@holyagent/core/pi/thinking.ts"
import { Effect, Schema } from "effect"

const roles = RoleTask.literals as ReadonlyArray<RoleTask>

const decode = (value: unknown) =>
  Effect.runPromise(Schema.decodeUnknownEffect(Config, { onExcessProperty: "error" })(value))

/** Every non-empty ordered selection of the providers: the config orders `pi.providers` can take. */
const orders = (items: ReadonlyArray<PiProvider>): ReadonlyArray<ReadonlyArray<PiProvider>> =>
  items.flatMap((item, index) => {
    const rest = items.filter((_, other) => other !== index)
    return [[item], ...orders(rest).map((tail) => [item, ...tail])]
  })

const COMBINATIONS = orders(PiProvider.literals)

/** The models of a provider's table and its `fast` flash model: every model a profile can route to. */
const modelsOf = (provider: PiProvider): ReadonlySet<string> => {
  const { flash } = FAST_PROFILES[provider]
  return new Set([
    ...Object.values(PROVIDER_ROUTES[provider]).map((row) => row.model),
    ...(flash === undefined ? [] : [flash]),
  ])
}

describe("the fast profile moves specialists, never the root", () => {
  test("the root is identical under fast and normal for every provider combination", async () => {
    let differing = 0
    for (const providers of COMBINATIONS) {
      const normal = rootModelSettings(await decode({ pi: { providers } }))
      const fast = rootModelSettings(await decode({ pi: { providers, profile: "fast" } }))
      if (JSON.stringify(normal) !== JSON.stringify(fast)) differing += 1
    }
    expect(differing).toBe(0)
  })

  /**
   * A provider whose `fast` profile has nothing to move to: no flash model, and every row already
   * at the lowest level its model takes. Kimi is the only one since no route runs above `xhigh`:
   * every Kimi row is at `high`, the floor of both its models.
   */
  const hasNothingToStepDownTo = (provider: PiProvider): boolean => {
    const { flash, levels } = FAST_PROFILES[provider]
    return (
      flash === undefined &&
      Object.values(PROVIDER_ROUTES[provider]).every((row) => levels(row.model)[0] === row.thinking)
    )
  }

  test("fast changes specialist rows on every provider with a level or a flash model to move to, and never to a model outside the table or its flash model", async () => {
    const stuck: Array<PiProvider> = []
    for (const provider of PiProvider.literals) {
      const tableModels = modelsOf(provider)
      let changed = 0
      for (const role of roles) {
        const a = enabledProviderRoute(role, provider, undefined, false, "normal")
        const b = enabledProviderRoute(role, provider, undefined, false, "fast")
        expect(tableModels.has(b.model)).toBe(true)
        if (a.model !== b.model || a.thinking !== b.thinking) changed += 1
      }
      if (hasNothingToStepDownTo(provider)) {
        stuck.push(provider)
        expect(changed, provider).toBe(0)
      } else expect(changed, provider).toBeGreaterThan(0)
    }
    expect(stuck).toEqual(["kimi-coding-global"])
  })
})

describe("c16: no Pi or Codex route uses low thinking", () => {
  const levels = ["off", "minimal", "low"]

  test("no table row, profile or screen route of any provider is below medium", async () => {
    for (const provider of PiProvider.literals) {
      for (const [key, row] of Object.entries(PROVIDER_ROUTES[provider])) {
        expect(levels).not.toContain(row.thinking)
        expect(key.length).toBeGreaterThan(0)
      }
      const config = await decode({ pi: { providers: [provider], profile: "fast" } })
      for (const key of ["root", ...roles] as const) {
        expect(levels).not.toContain(routeModel(config, key).thinking)
        expect(levels).not.toContain(routeModel(config, key, { screen: true }).thinking)
      }
    }
  })
})

describe("c17: no route runs above xhigh", () => {
  /** The maintainer's standing ceiling: a route of any harness, provider or profile stops here. */
  const CEILING: Thinking = "xhigh"
  const above = (level: string) => THINKING_RANK[level as Thinking] > THINKING_RANK[CEILING]

  test("no table row, profile row or screen route of any provider is above xhigh", async () => {
    const offenders: Array<string> = []
    for (const provider of PiProvider.literals) {
      for (const [key, row] of Object.entries(PROVIDER_ROUTES[provider]))
        if (above(row.thinking)) offenders.push(`${provider} ${key} ${row.thinking}`)
      for (const profile of ["normal", "fast"] as const) {
        for (const key of ["root", ...roles] as const) {
          for (const screen of [false, true]) {
            const { thinking } = enabledProviderRoute(key, provider, undefined, screen, profile)
            if (above(thinking)) offenders.push(`${provider} ${profile} ${key} ${thinking}`)
          }
        }
      }
      const config = await decode({ pi: { providers: [provider], profile: "fast" } })
      for (const key of ["root", ...roles] as const)
        for (const screen of [false, true])
          if (above(routeModel(config, key, { screen }).thinking))
            offenders.push(`${provider} config ${key}`)
    }
    expect(offenders).toEqual([])
  })
})
