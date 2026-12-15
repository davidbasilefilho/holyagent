import { describe, expect, test } from "bun:test"

import {
  DOMAIN_ORDER,
  orchestrationOrder,
  REVIEWS,
  ROLE_DOMAIN,
} from "@holyagent/core/pi/domains.ts"
import { FAST_PROFILES } from "@holyagent/core/pi/fast.ts"
import { THINKING_RANK } from "@holyagent/core/pi/thinking.ts"
import { classifyProviderFailure, type ProviderCooldown } from "@holyagent/core/state/cooldowns.ts"
import { Effect, Schema } from "effect"

import { ROOT_EFFORTS } from "../../core/src/setup/settings.ts"
import { Config, PROVIDER_ROUTES, PiProvider, type Thinking } from "../src/config/schema.ts"
import { RoleTask, routeFor } from "../src/domain/route.ts"
import {
  enabledProviderRoute,
  PROVIDERS,
  rootModelSettings,
  routeModel,
} from "../src/pi/provider.ts"
import { selectConfiguredRoute } from "../src/routing/selection.ts"
import { CODEX_ROOT_ONLY_EFFORT, codexRoleFiles } from "../src/setup/codex/assets.ts"

// The routing-quality numbers of the mixed-provider hillclimb. Each BEFORE constant is what the
// recorded baseline (the base commit, measured with the same selection entry point on a Kimi plus
// Codex config and a full catalog) produced; each test measures the same quantity now and pins the
// result, so a regression in any increment fails here with the number it was measured against.

const roles = RoleTask.literals as ReadonlyArray<RoleTask>
const NOW = "2026-12-07T12:00:00.000Z"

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

/** The catalog Pi would list for these providers: every model their tables and flash models use. */
const catalogOf = (providers: ReadonlyArray<PiProvider>) =>
  providers.flatMap((provider) => {
    const models = modelsOf(provider)
    return [...models].map((id) => ({ provider: PROVIDERS[provider].id, id }))
  })

const select = (
  config: Config,
  providers: ReadonlyArray<PiProvider>,
  role: RoleTask,
  options: {
    readonly profile?: "normal" | "fast"
    readonly catalog?: ReadonlyArray<{ readonly provider: string; readonly id: string }>
    readonly cooldowns?: ReadonlyArray<ProviderCooldown>
  } = {},
) =>
  selectConfiguredRoute(
    config,
    { version: 1, pi: { providers: [...providers], profile: options.profile } } as never,
    "pi",
    role,
    false,
    options.profile ?? "normal",
    NOW,
    options.catalog,
    options.cooldowns === undefined ? {} : { cooldowns: options.cooldowns },
  )

const KIMI_CODEX = ["kimi-coding-global", "openai-codex"] as const

describe("increment (c): the root follows pi.providers", () => {
  // BEFORE: the root of [openai-codex, kimi-coding-global] was kimi-coding (legacy pi.provider).
  const BEFORE_ROOT_FOR_CODEX_FIRST = "kimi-coding"

  test("the root's provider is the first provider of the routing order, in every combination", async () => {
    let followed = 0
    for (const providers of COMBINATIONS) {
      const config = await decode({ pi: { providers } })
      const first = orchestrationOrder(providers)[0]
      if (first === undefined) throw new Error("empty order")
      const settings = rootModelSettings(config)
      expect(settings?.defaultProvider).toBe(PROVIDERS[first].id)
      expect(settings?.defaultModel).toBe(PROVIDER_ROUTES[first].root.model)
      followed += 1
    }
    expect(followed).toBe(COMBINATIONS.length)
    expect(COMBINATIONS.length).toBe(325)
  })

  test("with openai-codex enabled the root is gpt-6.3-astra, in every combination and under fast", async () => {
    let checked = 0
    for (const providers of COMBINATIONS.filter((combination) =>
      combination.includes("openai-codex"),
    )) {
      for (const profile of [undefined, "fast"] as const) {
        const config = await decode({
          pi: { providers, ...(profile === undefined ? {} : { profile }) },
        })
        expect(rootModelSettings(config)).toMatchObject({
          defaultProvider: "openai-codex",
          defaultModel: "gpt-6.3-astra",
        })
        checked += 1
      }
    }
    expect(checked).toBe(522)
  })

  test("Codex first in the written order is the root's provider now, where it was Kimi", async () => {
    const config = await decode({ pi: { providers: ["openai-codex", "kimi-coding-global"] } })
    expect(BEFORE_ROOT_FOR_CODEX_FIRST).toBe("kimi-coding")
    expect(rootModelSettings(config)?.defaultProvider).toBe("openai-codex")
  })
})

describe("increment (d): the fast profile moves specialists, never the root", () => {
  // BEFORE: fast changed 0 specialist rows of the mixed Kimi plus Codex config (the root alone moved).
  const BEFORE_FAST_SPECIALISTS_CHANGED = 0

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
      const catalog = catalogOf([provider])
      const normal = await decode({ pi: { providers: [provider] } })
      const fast = await decode({ pi: { providers: [provider], profile: "fast" } })
      const tableModels = modelsOf(provider)
      let changed = 0
      for (const role of roles) {
        const a = select(normal, [provider], role, { catalog })
        const b = select(fast, [provider], role, { catalog, profile: "fast" })
        expect(tableModels.has(b.model.split("/").slice(1).join("/"))).toBe(true)
        if (a.model !== b.model || a.effort !== b.effort) changed += 1
      }
      if (hasNothingToStepDownTo(provider)) {
        stuck.push(provider)
        expect(changed, provider).toBe(0)
      } else expect(changed, provider).toBeGreaterThan(BEFORE_FAST_SPECIALISTS_CHANGED)
    }
    expect(stuck).toEqual(["kimi-coding-global"])
  })
})

describe("increment (c): a missing catalog no longer fails every mixed dispatch", () => {
  // BEFORE: all 18 roles of the mixed Kimi plus Codex config errored without a catalog.
  const BEFORE_NO_CATALOG_ERRORS = 18

  test("no role errors without a catalog, in any mixed combination", async () => {
    expect(BEFORE_NO_CATALOG_ERRORS).toBe(roles.length)
    let errors = 0
    for (const providers of COMBINATIONS.filter((combination) => combination.length > 1)) {
      const config = await decode({ pi: { providers } })
      for (const role of roles) {
        const selection = select(config, providers, role)
        if (selection.error !== undefined || selection.model === "") errors += 1
      }
    }
    expect(errors).toBe(0)
  })

  test("the deterministic route is explained as unchecked", async () => {
    const config = await decode({ pi: { providers: KIMI_CODEX } })
    const selection = select(config, KIMI_CODEX, "Worker.implementation")
    expect(selection.reason).toContain("catalog")
  })
})

describe("increment (b): failover", () => {
  // BEFORE: after a 429 from the provider that held 9 of the 18 roles, the next dispatch still put
  // all 9 on it (no state), and a model missing from the catalog aborted the dispatch.
  const BEFORE_ROLES_ON_FAILED_PROVIDER = 9

  test("after a 429 no role is dispatched to the cooled provider while another is eligible", async () => {
    const config = await decode({ pi: { providers: KIMI_CODEX } })
    const catalog = catalogOf(KIMI_CODEX)
    const before = roles.filter(
      (role) => select(config, KIMI_CODEX, role, { catalog }).provider === "kimi-coding",
    )
    expect(BEFORE_ROLES_ON_FAILED_PROVIDER).toBe(9)
    expect(before.length).toBeGreaterThan(0)
    const cooldown = classifyProviderFailure(
      "kimi-coding",
      { status: 429, headers: {} },
      new Date(NOW),
    )
    if (cooldown === undefined) throw new Error("429 must cool the provider")
    const after = roles.filter((role) => {
      const selection = select(config, KIMI_CODEX, role, { catalog, cooldowns: [cooldown] })
      return selection.provider === "kimi-coding"
    })
    expect(after.length).toBe(0)
  })

  test("the reason names the provider that was skipped", async () => {
    const config = await decode({ pi: { providers: KIMI_CODEX } })
    const cooldown = classifyProviderFailure(
      "kimi-coding",
      { status: 401, headers: {} },
      new Date(NOW),
    )
    if (cooldown === undefined) throw new Error("401 must cool the provider")
    const selection = select(config, KIMI_CODEX, "Worker.implementation", {
      catalog: catalogOf(KIMI_CODEX),
      cooldowns: [cooldown],
    })
    expect(selection.provider).toBe("openai-codex")
    expect(selection.skipped.map((entry) => entry.provider)).toContain("kimi-coding")
    expect(selection.reason).toContain("kimi-coding")
  })

  test("a model the catalog lacks fails over to the next provider, for every role and combination", async () => {
    let aborted = 0
    let onMissing = 0
    for (const providers of COMBINATIONS.filter((combination) => combination.length > 1)) {
      const config = await decode({ pi: { providers } })
      const [lacking, ...rest] = providers
      if (lacking === undefined) continue
      const catalog = catalogOf(rest)
      for (const role of roles) {
        const selection = select(config, providers, role, { catalog })
        if (selection.error !== undefined) aborted += 1
        if (
          selection.provider === PROVIDERS[lacking].id &&
          !rest.some((p) => PROVIDERS[p].id === PROVIDERS[lacking].id)
        )
          onMissing += 1
      }
    }
    expect(aborted).toBe(0)
    expect(onMissing).toBe(0)
  })
})

// The maintainer's order of each domain, written out here independently of the data module so the
// test pins the selection, not the module against itself.
const EXPECTED_ORDER = {
  orchestration: ["openai-codex", "minimax", "zai", "kimi-coding-global", "opencode-go"],
  visual: ["minimax", "openai-codex", "zai", "kimi-coding-global", "opencode-go"],
  light: ["minimax", "openai-codex", "zai", "kimi-coding-global", "opencode-go"],
  writing: ["kimi-coding-global", "openai-codex", "minimax", "zai", "opencode-go"],
  engineering: ["openai-codex", "zai", "minimax", "kimi-coding-global", "opencode-go"],
} as const satisfies Record<keyof typeof DOMAIN_ORDER, ReadonlyArray<PiProvider>>

const idOf = (provider: PiProvider) => PROVIDERS[provider].id

/** The provider a role should take when `providers` are enabled, from the written-out orders. */
const expectedProvider = (providers: ReadonlyArray<PiProvider>, role: RoleTask): string => {
  const order = EXPECTED_ORDER[ROLE_DOMAIN[role]].filter((provider) => providers.includes(provider))
  const writers = new Set(
    (REVIEWS[role] ?? []).map((writer) => {
      const first = EXPECTED_ORDER[ROLE_DOMAIN[writer]].find((provider) =>
        providers.includes(provider),
      )
      return first
    }),
  )
  const apart = order.find((provider) => !writers.has(provider))
  const chosen = order.length > 1 && writers.has(order[0]) && apart !== undefined ? apart : order[0]
  if (chosen === undefined) throw new Error("no provider")
  return idOf(chosen)
}

describe("increment (a): role selection by domain replaces the role-name hash", () => {
  test("every role takes the first provider of its domain's order, in every combination, with and without a catalog", async () => {
    let checked = 0
    for (const providers of COMBINATIONS.filter((combination) => combination.length > 1)) {
      const config = await decode({ pi: { providers } })
      const catalog = catalogOf(providers)
      for (const role of roles) {
        for (const known of [catalog, undefined]) {
          const selection = select(
            config,
            providers,
            role,
            known === undefined ? {} : { catalog: known },
          )
          expect(selection.provider).toBe(expectedProvider(providers, role))
          checked += 1
        }
      }
    }
    expect(checked).toBe(320 * 18 * 2)
  })

  test("the three-provider example puts visual on MiniMax M4, light on M3.1 Flash, writing on Kimi, the rest on Codex", async () => {
    const providers = ["minimax", "kimi-coding-global", "openai-codex"] as const
    const config = await decode({ pi: { providers } })
    const catalog = catalogOf(providers)
    const model = (role: RoleTask) => select(config, providers, role, { catalog }).model
    expect(model("Worker.visual")).toBe("minimax/MiniMax-M4")
    expect(model("Explorer.map")).toBe("minimax/MiniMax-M3.1-Flash")
    expect(model("Worker.mechanical")).toBe("minimax/MiniMax-M3.1-Flash")
    expect(model("Librarian.research")).toBe("kimi-coding/k3.1-pro")
    expect(model("Worker.implementation")).toBe("openai-codex/gpt-6.3-astra")
    expect(model("Worker.debugging")).toBe("openai-codex/gpt-6.3-astra")
    expect(rootModelSettings(config)?.defaultModel).toBe("gpt-6.3-astra")
  })

  test("GLM-5.4 serves engineering above MiniMax and Kimi and below Codex's Astra", async () => {
    const providers = ["minimax", "zai", "kimi-coding-global"] as const
    const config = await decode({ pi: { providers } })
    const selection = select(config, providers, "Worker.debugging", {
      catalog: catalogOf(providers),
    })
    expect(selection.model).toBe("zai/glm-5.4")
    const withCodex = [...providers, "openai-codex"] as const
    const both = await decode({ pi: { providers: withCodex } })
    expect(
      select(both, withCodex, "Worker.debugging", { catalog: catalogOf(withCodex) }).model,
    ).toBe("openai-codex/gpt-6.3-astra")
  })

  test("MiniMax M4 beats GLM-5.4 in visual and orchestration", async () => {
    const providers = ["zai", "minimax"] as const
    const config = await decode({ pi: { providers } })
    expect(
      select(config, providers, "Worker.visual", { catalog: catalogOf(providers) }).model,
    ).toBe("minimax/MiniMax-M4")
    expect(rootModelSettings(config)?.defaultProvider).toBe("minimax")
  })

  test("the reason names the domain order", async () => {
    const config = await decode({ pi: { providers: KIMI_CODEX } })
    expect(
      select(config, KIMI_CODEX, "Worker.visual", { catalog: catalogOf(KIMI_CODEX) }).reason,
    ).toContain("Provider order for visual work")
  })
})

describe("increment (a): no writer shares a provider with its reviewer", () => {
  // BEFORE, from the recorded baseline rows (Kimi plus Codex, full catalog): of the writer and
  // reviewer pairs below, 6 shared a provider; across all six writers (Worker.mechanical,
  // implementation, integration, operations, debugging, visual) and all six reviewers, 14 of 36.
  const BEFORE_REVIEWED_PAIRS_SHARING = 6
  const BEFORE_ALL_PAIRS_SHARING = 14
  const WRITERS = [
    "Worker.mechanical",
    "Worker.implementation",
    "Worker.integration",
    "Worker.operations",
    "Worker.debugging",
    "Worker.visual",
  ] as const
  const REVIEWERS = [
    "Reviewer.code",
    "Reviewer.testing",
    "Reviewer.audit",
    "Reviewer.security",
    "Reviewer.artifact",
    "Reviewer.visual",
  ] as const

  test("no reviewed writer shares a provider with its reviewer, in every combination of two or more providers", async () => {
    expect(BEFORE_REVIEWED_PAIRS_SHARING).toBe(6)
    expect(BEFORE_ALL_PAIRS_SHARING).toBe(14)
    let pairs = 0
    let sharing = 0
    for (const providers of COMBINATIONS.filter((combination) => combination.length > 1)) {
      const config = await decode({ pi: { providers } })
      const catalog = catalogOf(providers)
      for (const reviewer of REVIEWERS) {
        for (const writer of REVIEWS[reviewer] ?? []) {
          pairs += 1
          const a = select(config, providers, writer, { catalog }).provider
          const b = select(config, providers, reviewer, { catalog }).provider
          if (a === b) sharing += 1
        }
      }
    }
    expect(pairs).toBe(320 * 16)
    expect(sharing).toBe(0)
  })

  test("with one provider writer and reviewer share it, as there is no other", async () => {
    for (const provider of PiProvider.literals) {
      const config = await decode({ pi: { providers: [provider] } })
      const catalog = catalogOf([provider])
      expect(select(config, [provider], "Reviewer.code", { catalog }).provider).toBe(idOf(provider))
    }
  })

  test("a reviewer still fails over to the writer's provider when it is the only one eligible", async () => {
    const providers = ["openai-codex", "minimax"] as const
    const config = await decode({ pi: { providers } })
    const selection = select(config, providers, "Reviewer.code", {
      catalog: catalogOf(["openai-codex"]),
    })
    expect(selection.provider).toBe("openai-codex")
  })

  test("on the baseline's config (Kimi plus Codex) all 36 writer and reviewer pairs differ, where 14 shared", async () => {
    const config = await decode({ pi: { providers: KIMI_CODEX } })
    const catalog = catalogOf(KIMI_CODEX)
    let sharing = 0
    for (const writer of WRITERS)
      for (const reviewer of REVIEWERS)
        if (
          select(config, KIMI_CODEX, writer, { catalog }).provider ===
          select(config, KIMI_CODEX, reviewer, { catalog }).provider
        )
          sharing += 1
    expect(sharing).toBe(0)
  })
})

describe("c16: no route uses low thinking", () => {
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

  test("no selection of any combination, role or profile is below medium", async () => {
    for (const providers of COMBINATIONS.filter((combination) => combination.length <= 2)) {
      for (const profile of ["normal", "fast"] as const) {
        const config = await decode({ pi: { providers, profile } })
        const catalog = catalogOf(providers)
        for (const role of roles) {
          const selection = select(config, providers, role, { catalog, profile })
          expect(levels).not.toContain(selection.effort)
          for (const fallback of selection.fallbacks) expect(levels).not.toContain(fallback.effort)
        }
      }
    }
  })

  test("the native Codex role files and the Claude role specs have no low level", () => {
    for (const file of codexRoleFiles())
      expect(file.content).not.toMatch(/model_reasoning_effort = "(low|minimal|off)"/)
    for (const role of roles) expect(levels).not.toContain(routeFor(role).effort)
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

  test("no selection of any combination, role or profile is above xhigh", async () => {
    for (const providers of COMBINATIONS.filter((combination) => combination.length <= 2)) {
      for (const profile of ["normal", "fast"] as const) {
        const config = await decode({ pi: { providers, profile } })
        const catalog = catalogOf(providers)
        for (const role of roles) {
          const selection = select(config, providers, role, { catalog, profile })
          expect(above(selection.effort), `${providers.join("+")} ${profile} ${role}`).toBe(false)
          for (const fallback of selection.fallbacks) expect(above(fallback.effort)).toBe(false)
        }
      }
    }
  })

  test("the native Codex role files, the Claude role specs and the Claude root efforts stop at xhigh", () => {
    for (const file of codexRoleFiles()) {
      const level = /model_reasoning_effort = "([a-z]+)"/.exec(file.content)?.[1]
      expect(level, file.path).toBeDefined()
      expect(above(level ?? "max"), file.path).toBe(false)
    }
    expect(above(CODEX_ROOT_ONLY_EFFORT)).toBe(false)
    for (const role of roles) expect(above(routeFor(role).effort), role).toBe(false)
    for (const effort of Object.values(ROOT_EFFORTS)) expect(above(effort)).toBe(false)
  })

  test("a row that ran at max takes the highest level its model runs at: xhigh for MiniMax M4, high for GLM and Kimi", () => {
    // BEFORE: every row below ran at max.
    const writers = ["Worker.implementation", "Worker.integration", "Worker.debugging"] as const
    const judges = ["Reviewer.code", "Reviewer.security"] as const
    const level = (provider: PiProvider, key: RoleTask) => PROVIDER_ROUTES[provider][key].thinking
    for (const key of [...writers, ...judges]) {
      expect(level("minimax", key), `minimax ${key}`).toBe("xhigh")
      expect(level("zai", key), `zai ${key}`).toBe("high")
    }
    for (const key of writers) expect(level("opencode-go", key), `go ${key}`).toBe("xhigh")
    for (const key of judges) expect(level("opencode-go", key), `go ${key}`).toBe("high")
    for (const key of [...writers, ...judges, "Reviewer.testing", "Reviewer.artifact"] as const)
      expect(level("kimi-coding-global", key), `kimi ${key}`).toBe("high")
  })
})

describe("each preference entry names its basis", () => {
  test("every domain orders every provider once, each with a maintainer point or a cited evidence row", () => {
    expect(Object.keys(DOMAIN_ORDER).toSorted()).toEqual(Object.keys(EXPECTED_ORDER).toSorted())
    for (const [domain, entries] of Object.entries(DOMAIN_ORDER)) {
      expect(entries.map((entry) => entry.provider)).toEqual([
        ...EXPECTED_ORDER[domain as keyof typeof EXPECTED_ORDER],
      ])
      for (const { basis } of entries) {
        if (basis.kind === "maintainer") {
          expect(basis.point).toMatch(/^\([123]\) /)
          if (basis.evidence !== undefined) expect(basis.evidence).toMatch(/^E[1-9][0-9]*[,: ]/)
        } else expect(basis.row).toMatch(/^E[1-9][0-9]*[,:] /)
      }
    }
  })

  test("every role has a domain", () => {
    expect(Object.keys(ROLE_DOMAIN).toSorted()).toEqual([...roles].toSorted())
  })
})
