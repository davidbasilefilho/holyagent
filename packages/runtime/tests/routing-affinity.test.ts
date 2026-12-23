import { describe, expect, test } from "bun:test"
import { mkdtemp, readFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { Config, type PiProvider } from "@holyagent/core/config/schema.ts"
import type { RoleTask } from "@holyagent/core/domain/route.ts"
import { enabledProviderRoute, PROVIDERS } from "@holyagent/core/pi/provider.ts"
import { AA_PI_COMPARISON } from "@holyagent/core/routing/evidence.ts"
import { selectConfiguredRoute } from "@holyagent/core/routing/selection.ts"
import type { RouteBinding } from "@holyagent/core/state/affinity.ts"
import { readThreadAffinity, recordThreadRun } from "@holyagent/core/state/affinity.ts"
import { classifyProviderFailure } from "@holyagent/core/state/cooldowns.ts"
import {
  activeQuotas,
  MAX_RESET_DAYS,
  parseQuotaReset,
  type ProviderQuota,
  writeProviderQuota,
} from "@holyagent/core/state/quota.ts"
import { Effect, Schema } from "effect"

const NOW = "2026-12-07T12:00:00.000Z"
const now = new Date(NOW)

const decode = (value: unknown) =>
  Effect.runPromise(Schema.decodeUnknownEffect(Config, { onExcessProperty: "error" })(value))

/** The catalog Pi would list: the models the providers' tables give these roles. */
const catalogOf = (providers: ReadonlyArray<PiProvider>, roles: ReadonlyArray<RoleTask>) =>
  providers.flatMap((provider) =>
    roles.map((role) => {
      const route = enabledProviderRoute(role, provider, undefined, false, "normal")
      return { provider: route.provider, id: route.model }
    }),
  )

const quota = (provider: string, minutesAhead: number): ProviderQuota => ({
  provider,
  at: NOW,
  resetAt: new Date(now.getTime() + minutesAhead * 60_000).toISOString(),
  source: "x-ratelimit-reset-requests",
})

interface Setup {
  readonly providers: ReadonlyArray<PiProvider>
  readonly role: RoleTask
  readonly extra?: Record<string, unknown>
}

const prepare = async ({ providers, role, extra }: Setup) => {
  const config = await decode({ pi: { providers }, ...extra })
  const catalog = catalogOf(providers, [role, "Worker.implementation"])
  const select = (options: Parameters<typeof selectConfiguredRoute>[8] = {}, available = catalog) =>
    selectConfiguredRoute(
      config,
      { version: 1, pi: { providers: [...providers] } } as never,
      "pi",
      role,
      false,
      "normal",
      NOW,
      available,
      options,
    )
  return { config, catalog, select }
}

const binding = (provider: PiProvider, model: string): RouteBinding => ({
  provider: PROVIDERS[provider].id,
  model,
})

describe("cache affinity: a thread stays on the route it ran on", () => {
  test("keeps an eligible, available provider that another one precedes in the order", async () => {
    const { select } = await prepare({
      providers: ["zai", "minimax", "opencode-go"],
      role: "Worker.implementation",
    })
    expect(select().provider).toBe("zai")
    const kept = select({ affinity: binding("minimax", "MiniMax-M4") })
    expect(kept).toMatchObject({
      provider: "minimax",
      model: "minimax/MiniMax-M4",
      thread: { state: "kept", from: { provider: "minimax", model: "MiniMax-M4" } },
    })
    expect(kept.thread).not.toHaveProperty("reason")
    expect(kept.fallbacks.map((route) => route.provider)).toEqual(["zai", "opencode-go"])
    expect(kept.reason).toContain("Kept minimax")
  })

  test("a first run has no thread outcome and follows the order", async () => {
    const { select } = await prepare({
      providers: ["zai", "minimax"],
      role: "Worker.implementation",
    })
    const first = select()
    expect(first.provider).toBe("zai")
    expect(first).not.toHaveProperty("thread")
  })

  test("moves when the provider is exhausted, and says so with the reason", async () => {
    const { select } = await prepare({
      providers: ["zai", "minimax"],
      role: "Worker.implementation",
    })
    const cooldown = classifyProviderFailure("minimax", { status: 429, headers: {} }, now)
    if (cooldown === undefined) throw new Error("no cooldown")
    const moved = select({
      affinity: binding("minimax", "MiniMax-M4"),
      cooldowns: [cooldown],
    })
    expect(moved.provider).toBe("zai")
    expect(moved.thread).toMatchObject({
      state: "moved",
      from: { provider: "minimax", model: "MiniMax-M4" },
    })
    expect(moved.thread?.reason).toMatch(/^exhausted: cooling down until .*HTTP 429/)
    expect(moved.reason).toContain("Moved from minimax")
  })

  test("moves when the credentials failed (unavailable) and when the model left the catalog", async () => {
    const { select, catalog } = await prepare({
      providers: ["zai", "minimax"],
      role: "Worker.implementation",
    })
    const unauthorized = classifyProviderFailure("minimax", { status: 401, headers: {} }, now)
    if (unauthorized === undefined) throw new Error("no cooldown")
    const credentials = select({
      affinity: binding("minimax", "MiniMax-M4"),
      cooldowns: [unauthorized],
    })
    expect(credentials.provider).toBe("zai")
    expect(credentials.thread?.reason).toMatch(/^unavailable: cooling down until .*HTTP 401/)

    const missing = select(
      { affinity: binding("minimax", "MiniMax-M4") },
      catalog.filter((entry) => entry.provider !== "minimax"),
    )
    expect(missing.provider).toBe("zai")
    expect(missing.thread).toMatchObject({ state: "moved" })
    expect(missing.thread?.reason).toBe(
      "unavailable: MiniMax-M4 is not in the authenticated Pi model catalog",
    )
  })

  test("moves when the provider is no longer eligible: disabled, or its route names another model", async () => {
    const { select } = await prepare({
      providers: ["zai", "minimax"],
      role: "Worker.implementation",
    })
    const disabled = select({ affinity: binding("opencode-go", "minimax-m4") })
    expect(disabled.provider).toBe("zai")
    expect(disabled.thread?.reason).toMatch(/^ineligible: opencode-go is no longer among/)

    const changed = select({ affinity: binding("minimax", "MiniMax-M3.1-Flash") })
    expect(changed.provider).toBe("zai")
    expect(changed.thread?.reason).toBe(
      "ineligible: the route of minimax for this role now uses MiniMax-M4, not MiniMax-M3.1-Flash",
    )
  })

  test("a reviewer does not stay on the provider of the writer it judges while another is eligible", async () => {
    const { select } = await prepare({
      providers: ["openai-codex", "zai"],
      role: "Reviewer.code",
    })
    // Codex runs the writers, so the reviewer takes Z.ai, and a reviewer that ran on Codex moves.
    expect(select().provider).toBe("zai")
    const moved = select({ affinity: binding("openai-codex", "gpt-6.3-astra") })
    expect(moved.provider).toBe("zai")
    expect(moved.thread).toMatchObject({ state: "moved" })
    expect(moved.thread?.reason).toContain("runs the writer this role reviews")
    // With no other provider eligible the writer's provider is kept.
    const cooldown = classifyProviderFailure("zai", { status: 429, headers: {} }, now)
    if (cooldown === undefined) throw new Error("no cooldown")
    expect(
      select({ affinity: binding("openai-codex", "gpt-6.3-astra"), cooldowns: [cooldown] }).thread,
    ).toMatchObject({ state: "kept" })
  })

  test("a single provider has nothing to choose between, so no outcome is reported", async () => {
    const { select } = await prepare({ providers: ["minimax"], role: "Worker.implementation" })
    expect(select({ affinity: binding("minimax", "MiniMax-M4") })).not.toHaveProperty("thread")
  })
})

describe("soonest reset among providers that serve a role equally", () => {
  const equal = { providers: ["minimax", "opencode-go"], role: "Worker.implementation" } as const

  test("without a known reset the existing order holds", async () => {
    const { select } = await prepare(equal)
    const first = select()
    expect(first.provider).toBe("minimax")
    expect(first.fallbacks.map((route) => route.provider)).toEqual(["opencode-go"])
    expect(first.reason).not.toContain("quota resets")
    // One known reset says nothing about the other provider's, so the order still holds.
    expect(select({ quotas: [quota("opencode-go", 60)] }).provider).toBe("minimax")
    expect(select({ quotas: [quota("minimax", 60)] }).provider).toBe("minimax")
  })

  test("the provider whose quota resets sooner goes first, and the other is its fallback", async () => {
    const { select } = await prepare(equal)
    const soonest = select({ quotas: [quota("minimax", 240), quota("opencode-go", 60)] })
    expect(soonest.provider).toBe("opencode-go")
    expect(soonest.model).toBe("opencode-go/minimax-m4")
    expect(soonest.fallbacks.map((route) => route.provider)).toEqual(["minimax"])
    expect(soonest.reason).toContain("the soonest reset goes first")
    // Reversed: the order's own first is also the soonest.
    expect(select({ quotas: [quota("minimax", 30), quota("opencode-go", 60)] }).provider).toBe(
      "minimax",
    )
  })

  test("a reset that has passed counts as unknown", async () => {
    const { select } = await prepare(equal)
    expect(select({ quotas: [quota("minimax", 240), quota("opencode-go", -5)] }).provider).toBe(
      "minimax",
    )
  })

  test("a cooling provider stays last whatever its reset, and a model of a different kind never moves", async () => {
    const { select } = await prepare({
      providers: ["zai", "minimax", "opencode-go"],
      role: "Worker.implementation",
    })
    // Z.ai serves GLM, not M4: it keeps its place first however late its reset is.
    const mixed = select({
      quotas: [quota("zai", 600), quota("minimax", 240), quota("opencode-go", 60)],
    })
    expect(mixed.provider).toBe("zai")
    expect(mixed.fallbacks.map((route) => route.provider)).toEqual(["opencode-go", "minimax"])
    const cooldown = classifyProviderFailure("opencode-go", { status: 429, headers: {} }, now)
    if (cooldown === undefined) throw new Error("no cooldown")
    const cooling = select({
      quotas: [quota("minimax", 240), quota("opencode-go", 60)],
      cooldowns: [cooldown],
    })
    expect(cooling.fallbacks.map((route) => route.provider)).toEqual(["minimax", "opencode-go"])
  })

  test("the warm cache outranks the sooner reset", async () => {
    const { select } = await prepare(equal)
    const kept = select({
      quotas: [quota("minimax", 240), quota("opencode-go", 60)],
      affinity: binding("minimax", "MiniMax-M4"),
    })
    expect(kept.provider).toBe("minimax")
    expect(kept.thread).toMatchObject({ state: "kept" })
  })
})

describe("evidence-ranked routing keeps the same two behaviours", () => {
  const rowOf = (provider: PiProvider, model: string, quality: number) => ({
    role: "Worker.implementation",
    harness: "pi",
    provider,
    model,
    effort: "max",
    plan: provider === "minimax" ? "m-plan" : "go",
    tier: "normal",
    ...AA_PI_COMPARISON,
    direction: "higher",
    quality,
    costKind: "quality-only",
    sourceUrl: "https://artificialanalysis.ai/agents/coding-agents",
    confidence: "test fixture",
    measuredAt: NOW,
  })
  const candidateOf = (provider: PiProvider, model: string) => ({
    role: "Worker.implementation",
    harness: "pi",
    provider,
    model,
    effort: "max",
    plan: provider === "minimax" ? "m-plan" : "go",
    tier: "normal",
    availability: "yes",
    capabilities: { tools: "yes" },
    requiredCapabilities: [],
    identityStable: true,
  })
  const ranked = (tied: boolean) => ({
    routing: {
      version: 1,
      maxAgeDays: 30,
      evidence: {
        version: 1,
        revision: "fixture-v1",
        retrievedAt: NOW,
        generatedAt: NOW,
        rows: [
          rowOf("minimax", "MiniMax-M4", 0.7),
          rowOf("opencode-go", "minimax-m4", tied ? 0.7 : 0.6),
        ],
      },
      benchmarks: [],
      candidates: [candidateOf("minimax", "MiniMax-M4"), candidateOf("opencode-go", "minimax-m4")],
    },
  })

  test("a tie on score goes to the soonest reset; a better score still wins", async () => {
    const tied = await prepare({
      providers: ["minimax", "opencode-go"],
      role: "Worker.implementation",
      extra: ranked(true),
    })
    expect(tied.select().provider).toBe("minimax")
    expect(tied.select().kind).toBe("ranked")
    const soonest = tied.select({ quotas: [quota("minimax", 240), quota("opencode-go", 60)] })
    expect(soonest).toMatchObject({ kind: "ranked", provider: "opencode-go", plan: "go" })
    const better = await prepare({
      providers: ["minimax", "opencode-go"],
      role: "Worker.implementation",
      extra: ranked(false),
    })
    expect(
      better.select({ quotas: [quota("minimax", 240), quota("opencode-go", 60)] }).provider,
    ).toBe("minimax")
  })

  test("the thread keeps its route against the evidence winner and moves when it is exhausted", async () => {
    const { select } = await prepare({
      providers: ["minimax", "opencode-go"],
      role: "Worker.implementation",
      extra: ranked(false),
    })
    expect(select().provider).toBe("minimax")
    const kept = select({ affinity: binding("opencode-go", "minimax-m4") })
    expect(kept.provider).toBe("opencode-go")
    expect(kept.thread).toMatchObject({ state: "kept" })
    const cooldown = classifyProviderFailure("opencode-go", { status: 402, headers: {} }, now)
    if (cooldown === undefined) throw new Error("no cooldown")
    const moved = select({ affinity: binding("opencode-go", "minimax-m4"), cooldowns: [cooldown] })
    expect(moved).toMatchObject({ kind: "ranked", provider: "minimax" })
    expect(moved.thread?.reason).toMatch(/^exhausted: /)
  })
})

describe("the evidence-ranked path is judged by the evidence alone", () => {
  const rowOf = (
    role: RoleTask,
    provider: string,
    model: string,
    effort: string,
    plan: string,
  ) => ({
    role,
    harness: "pi",
    provider,
    model,
    effort,
    plan,
    tier: "normal",
    ...AA_PI_COMPARISON,
    direction: "higher",
    quality: provider === "zai" ? 0.5 : 0.8,
    costKind: "quality-only",
    sourceUrl: "https://artificialanalysis.ai/agents/coding-agents",
    confidence: "test fixture",
    measuredAt: NOW,
  })
  const candidateOf = (
    role: RoleTask,
    provider: string,
    model: string,
    effort: string,
    plan: string,
  ) => ({
    role,
    harness: "pi",
    provider,
    model,
    effort,
    plan,
    tier: "normal",
    availability: "yes",
    capabilities: { tools: "yes" },
    requiredCapabilities: [],
    identityStable: true,
  })
  const declare = (
    role: RoleTask,
    routes: ReadonlyArray<readonly [provider: string, model: string, effort: string, plan: string]>,
  ) => ({
    routing: {
      version: 1,
      maxAgeDays: 30,
      evidence: {
        version: 1,
        revision: "fixture-v1",
        retrievedAt: NOW,
        generatedAt: NOW,
        rows: routes.map(([provider, model, effort, plan]) =>
          rowOf(role, provider, model, effort, plan),
        ),
      },
      benchmarks: [],
      candidates: routes.map(([provider, model, effort, plan]) =>
        candidateOf(role, provider, model, effort, plan),
      ),
    },
  })

  test("a reviewer's reason and thread outcome agree with the evidence winner, with no writer clause", async () => {
    const { select } = await prepare({
      providers: ["openai-codex", "zai"],
      role: "Reviewer.code",
      extra: declare("Reviewer.code", [
        ["openai-codex", "gpt-6.3-astra", "xhigh", "p"],
        ["zai", "glm-5.4", "high", "p"],
      ]),
    })
    // Codex runs the writers, yet the evidence ranks it first and the ranked path does not apply the
    // writer relation: the route, the reason and the thread outcome say the same thing.
    const first = select()
    expect(first).toMatchObject({ kind: "ranked", provider: "openai-codex" })
    expect(first.reason).not.toContain("runs the writer")
    expect(first.reason).not.toContain("rather than")
    const kept = select({ affinity: binding("openai-codex", "gpt-6.3-astra") })
    expect(kept).toMatchObject({
      kind: "ranked",
      provider: "openai-codex",
      thread: { state: "kept" },
    })
    expect(kept.reason).toContain("Kept openai-codex")
    expect(kept.reason).not.toContain("runs the writer")
  })

  test("a thread dispatched on a candidate model other than its provider's table row keeps its route", async () => {
    // The declared candidates name MiniMax-M3.1-Flash, while the provider tables name MiniMax-M4.
    const flash = { minimax: "MiniMax-M3.1-Flash", go: "minimax-m3.1-flash" }
    const { select, catalog } = await prepare({
      providers: ["minimax", "opencode-go"],
      role: "Worker.implementation",
      extra: declare("Worker.implementation", [
        ["minimax", flash.minimax, "medium", "minimax"],
        ["opencode-go", flash.go, "medium", "opencode-go"],
      ]),
    })
    const available = [
      ...catalog,
      { provider: "minimax", id: flash.minimax },
      { provider: "opencode-go", id: flash.go },
    ]
    const dispatched = select(
      { quotas: [quota("minimax", 240), quota("opencode-go", 60)] },
      available,
    )
    expect(dispatched).toMatchObject({ kind: "ranked", provider: "opencode-go" })
    // The order shifts after the dispatch (minimax now resets first); the thread's cache stays warm.
    const affinity = binding("opencode-go", flash.go)
    const gate = select(
      { quotas: [quota("minimax", 30), quota("opencode-go", 60)], affinity },
      available,
    )
    expect(gate).toMatchObject({
      kind: "ranked",
      provider: "opencode-go",
      model: `opencode-go/${flash.go}`,
      thread: { state: "kept", from: affinity },
    })
    // A model the declarations never name for the provider is still not its route.
    expect(
      select({ affinity: binding("opencode-go", "minimax-m3-old") }, available).thread,
    ).toMatchObject({ state: "moved" })
  })
})

describe("the affinity record", () => {
  const withDirectory = async (run: (directory: string) => Promise<void>) => {
    const directory = await mkdtemp(join(tmpdir(), "holyagent-affinity-"))
    try {
      await run(directory)
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  }
  const mm = { provider: "minimax", model: "MiniMax-M4" }
  const go = { provider: "opencode-go", model: "minimax-m4" }

  test("records the route a thread ran on, and a move with its reason", async () => {
    await withDirectory(async (directory) => {
      expect(await Effect.runPromise(readThreadAffinity(directory, "assignment-a"))).toBeUndefined()
      const first = await Effect.runPromise(
        recordThreadRun(directory, "assignment-a", mm, "max", now),
      )
      expect(first).toMatchObject({ thread: "assignment-a", route: mm, effort: "max", moves: [] })
      // The same route again changes no move, only the time.
      const again = await Effect.runPromise(
        recordThreadRun(directory, "assignment-a", mm, "max", new Date(now.getTime() + 1000)),
      )
      expect(again.moves).toEqual([])
      const moved = await Effect.runPromise(
        recordThreadRun(
          directory,
          "assignment-a",
          go,
          "max",
          new Date(now.getTime() + 2000),
          "exhausted: cooling down until later: HTTP 429",
        ),
      )
      expect(moved.route).toEqual(go)
      expect(moved.moves).toEqual([
        {
          at: "2026-12-07T12:00:02.000Z",
          from: mm,
          to: go,
          reason: "exhausted: cooling down until later: HTTP 429",
        },
      ])
      const stored = await Effect.runPromise(readThreadAffinity(directory, "assignment-a"))
      expect(stored).toEqual(moved)
      // Another thread has its own record.
      expect(await Effect.runPromise(readThreadAffinity(directory, "assignment-b"))).toBeUndefined()
    })
  })

  test("a damaged record forgets the route and blocks nothing, and the history is bounded", async () => {
    await withDirectory(async (directory) => {
      await Effect.runPromise(recordThreadRun(directory, "assignment-a", mm, "max", now))
      const file = join(directory, "local", "affinity", "assignment-a.json")
      expect(JSON.parse(await readFile(file, "utf8")).route).toEqual(mm)
      await Bun.write(file, "{not json")
      expect(await Effect.runPromise(readThreadAffinity(directory, "assignment-a"))).toBeUndefined()
      for (let index = 0; index < 30; index += 1)
        await Effect.runPromise(
          recordThreadRun(
            directory,
            "assignment-b",
            index % 2 === 0 ? mm : go,
            "max",
            now,
            "again",
          ),
        )
      const bounded = await Effect.runPromise(readThreadAffinity(directory, "assignment-b"))
      expect(bounded?.moves).toHaveLength(20)
    })
  })
})

describe("quota resets read from response headers", () => {
  const reset = (headers: Record<string, string>) => parseQuotaReset("minimax", headers, now)
  const in10m = new Date(now.getTime() + 10 * 60_000).toISOString()

  test("reads epoch seconds, seconds from now, OpenAI durations and dates", () => {
    expect(reset({ "x-codex-primary-reset-at": String(Date.parse(in10m) / 1000) })?.resetAt).toBe(
      in10m,
    )
    expect(reset({ "x-codex-secondary-reset-after-seconds": "600" })?.resetAt).toBe(in10m)
    expect(reset({ "X-RateLimit-Reset-Requests": "10m0s" })?.resetAt).toBe(in10m)
    expect(reset({ "x-ratelimit-reset-tokens": "1h0m30.5s" })?.resetAt).toBe(
      "2026-12-07T13:00:30.500Z",
    )
    expect(reset({ "anthropic-ratelimit-tokens-reset": in10m })?.resetAt).toBe(in10m)
    expect(reset({ "ratelimit-reset": String(Date.parse(in10m)) })?.resetAt).toBe(in10m)
    expect(reset({ "x-ratelimit-reset": "600" })).toMatchObject({
      provider: "minimax",
      at: NOW,
      source: "x-ratelimit-reset",
    })
  })

  test("takes the latest window, and ignores other headers, past, absurd and unreadable values", () => {
    expect(
      reset({ "x-ratelimit-reset-requests": "1s", "x-codex-primary-reset-after-seconds": "18000" })
        ?.resetAt,
    ).toBe("2026-12-07T17:00:00.000Z")
    expect(reset({ "retry-after": "60", "content-type": "application/json" })).toBeUndefined()
    expect(reset({ "x-ratelimit-reset": "soon" })).toBeUndefined()
    expect(reset({ "x-codex-primary-reset-at": String(now.getTime() / 1000 - 60) })).toBeUndefined()
    expect(reset({ "x-ratelimit-reset-requests": `${(MAX_RESET_DAYS + 1) * 24}h` })).toBeUndefined()
    expect(reset({})).toBeUndefined()
  })

  test("a per-minute rate limit is not a quota reset, however many headers name it", () => {
    expect(reset({ "x-ratelimit-reset-tokens": "1.5s" })).toBeUndefined()
    expect(reset({ "x-ratelimit-reset-requests": "20ms" })).toBeUndefined()
    expect(reset({ "x-ratelimit-reset": "60" })).toBeUndefined()
    expect(reset({ "x-ratelimit-reset-requests": "4m59s" })).toBeUndefined()
    expect(reset({ "x-ratelimit-reset-requests": "5m0s" })?.resetAt).toBe(
      "2026-12-07T12:05:00.000Z",
    )
    // The longer window of the same response is the one recorded.
    expect(
      reset({ "x-ratelimit-reset-requests": "1s", "x-codex-secondary-reset-after-seconds": "3600" })
        ?.resetAt,
    ).toBe("2026-12-07T13:00:00.000Z")
  })

  test("a header value that is not text cannot throw", () => {
    const odd = (value: unknown) =>
      parseQuotaReset(
        "minimax",
        { "x-ratelimit-reset": value as string, "x-codex-primary-reset-after-seconds": "600" },
        now,
      )
    for (const value of [600, null, undefined, ["600"], { a: 1 }, true])
      expect(odd(value)?.source).toBe("x-codex-primary-reset-after-seconds")
    expect(reset({ "x-ratelimit-reset": 600 as unknown as string })).toBeUndefined()
  })

  test("a recorded reset is read until it passes, and a damaged file blocks nothing", async () => {
    const directory = await mkdtemp(join(tmpdir(), "holyagent-quota-"))
    try {
      await Effect.runPromise(writeProviderQuota(directory, quota("minimax", 10)))
      await Bun.write(join(directory, "local", "quota", "broken.json"), "{not json")
      const during = await Effect.runPromise(
        activeQuotas(directory, new Date(now.getTime() + 60_000)),
      )
      expect(during.map((entry) => entry.provider)).toEqual(["minimax"])
      expect(
        await Effect.runPromise(activeQuotas(directory, new Date(now.getTime() + 11 * 60_000))),
      ).toEqual([])
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })
})
