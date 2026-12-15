import { expect, test } from "bun:test"
import { spawnSync } from "node:child_process"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { assignment, intent, makeContext } from "@holyagent/core"
import { readThreadAffinity } from "@holyagent/core/state/affinity.ts"
import { Effect } from "effect"

import { MINIMAX_MCP_SERVER, ZAI_MCP_SERVERS } from "../../../runtime/src/config/capabilities.ts"
import {
  authenticatedPiModels,
  checkProfileLaunch,
  recordProviderFailure,
  recordProviderQuota,
} from "../src/profile-gate.ts"
import { registerProviderServers } from "../src/provider-mcp.ts"

const CATALOG = [
  { provider: "kimi-coding", id: "kimi-for-coding" },
  { provider: "kimi-coding", id: "k3.1-pro" },
  { provider: "openai-codex", id: "gpt-6.2-sol" },
  { provider: "openai-codex", id: "gpt-6.3-astra" },
  { provider: "openai-codex", id: "gpt-6.1-terra" },
  { provider: "openai-codex", id: "gpt-6-luna" },
]

const fixture = async (
  providers: ReadonlyArray<string> = ["kimi-coding-global", "openai-codex"],
  catalog: typeof CATALOG = CATALOG,
  role: "Reviewer.testing" | "Worker.implementation" = "Reviewer.testing",
) => {
  const cwd = await mkdtemp(join(tmpdir(), "holyagent-failover-"))
  if (spawnSync("git", ["-C", cwd, "rev-parse", "--show-toplevel"]).status === 0)
    throw new Error("fixture is inside a git worktree")
  const env = { HOME: cwd }
  const context = await Effect.runPromise(
    makeContext({ cwd, env, host: "pi", authorize: () => true, deferRouting: true }),
  )
  await Effect.runPromise(intent.create(context, { objective: "failover fixture" }))
  await writeFile(join(cwd, ".holyagent", "config.json"), JSON.stringify({ pi: { providers } }))
  const piContext = { ...context, piModels: () => Effect.succeed(catalog) }
  const dispatch = (objective: string) =>
    Effect.runPromise(
      assignment.dispatch(piContext, {
        roleTask: role,
        objective,
        ...(role.startsWith("Worker.")
          ? { ownershipPaths: [`src/${objective.replaceAll(" ", "-")}`] }
          : {}),
        criteria: [{ text: "checked", blocking: true, dimension: "behavior" }],
      }),
    )
  // The next turn of an Assignment: a failed launch returns it to Ready, and it is dispatched again.
  const redispatch = (id: string) =>
    Effect.runPromise(
      assignment
        .record(context, { id, failed: true })
        .pipe(Effect.andThen(assignment.dispatch(piContext, { id }))),
    )
  const state = join(cwd, ".holyagent")
  return {
    cwd,
    env,
    dispatch,
    redispatch,
    state,
    close: () => rm(cwd, { recursive: true, force: true }),
  }
}

const providerOf = (launch: unknown) => (launch as { provider: string }).provider

test("a 429 from the dispatched provider moves the next dispatch to the next provider and the gate follows, with the reason shown", async () => {
  const f = await fixture()
  try {
    const first = await f.dispatch("before the error")
    const firstProvider = providerOf(first.launch)
    const other = firstProvider === "kimi-coding" ? "openai-codex" : "kimi-coding"
    const fallbacks = (first.launch as { fallbacks: ReadonlyArray<{ provider: string }> }).fallbacks
    expect(fallbacks.map((entry) => entry.provider)).toEqual([other])

    const recorded = await Effect.runPromise(
      recordProviderFailure(f.cwd, f.env, firstProvider, { status: 429, headers: {} }),
    )
    expect(recorded).toBe(true)

    const second = await f.dispatch("after the error")
    expect(providerOf(second.launch)).toBe(other)
    const launch = second.launch as {
      reason: string
      skipped: ReadonlyArray<{ provider: string; reason: string }>
    }
    expect(launch.skipped).toEqual([
      { provider: firstProvider, reason: expect.stringContaining("HTTP 429") },
    ])
    expect(launch.reason).toContain("cooling down")

    const call = (model: string, thinking: string, prompt: string, agent: string) => ({
      prompt,
      subagent_type: agent,
      model,
      thinking,
    })
    const to = second.launch as { model: string; effort: string }
    expect(
      await Effect.runPromise(
        checkProfileLaunch(
          call(to.model, to.effort, second.prompt, second.agent),
          f.cwd,
          f.env,
          CATALOG,
        ),
      ),
    ).toBeUndefined()
    // The old dispatch still names the cooled provider: the gate refuses it and names the route.
    const old = first.launch as { model: string; effort: string }
    expect(
      await Effect.runPromise(
        checkProfileLaunch(
          call(old.model, old.effort, first.prompt, first.agent),
          f.cwd,
          f.env,
          CATALOG,
        ),
      ),
    ).toContain(`first eligible route ${to.model}`)
  } finally {
    await f.close()
  }
})

test("other statuses leave the provider alone, and a cooldown writes nothing without profile routing", async () => {
  const f = await fixture()
  try {
    for (const status of [400, 403, 500, 503])
      expect(
        await Effect.runPromise(
          recordProviderFailure(f.cwd, f.env, "kimi-coding", { status, headers: {} }),
        ),
      ).toBe(false)
    expect(
      await Effect.runPromise(
        recordProviderFailure(f.cwd, f.env, undefined, { status: 429, headers: {} }),
      ),
    ).toBe(false)
    await writeFile(join(f.cwd, ".holyagent", "config.json"), JSON.stringify({ pi: {} }))
    expect(
      await Effect.runPromise(
        recordProviderFailure(f.cwd, f.env, "kimi-coding", { status: 429, headers: {} }),
      ),
    ).toBe(false)
  } finally {
    await f.close()
  }
})

test("an unreadable registry is undefined, not an empty catalog", () => {
  expect(authenticatedPiModels(() => undefined)).toBeUndefined()
  expect(
    authenticatedPiModels(() => ({
      getAvailable: () => {
        throw new Error("registry failed")
      },
    })),
  ).toBeUndefined()
  expect(authenticatedPiModels(() => ({ getAvailable: () => [] }))).toEqual([])
})

test("provider MCP servers register for the roles granted them, with the key variable named, and skip a missing key", () => {
  const registered: Array<{ name: string; config: Record<string, unknown> }> = []
  const register = (name: string, config: Record<string, unknown>) => {
    registered.push({ name, config })
  }
  const all = [MINIMAX_MCP_SERVER, ...ZAI_MCP_SERVERS]
  const env = { MINIMAX_API_KEY: "sk-cp-test", ZAI_API_KEY: "zai-test" }

  const librarian = registerProviderServers(register as never, "librarian-research", all, env)
  expect(librarian.failures).toEqual([])
  expect(librarian.registered).toEqual([
    "holyagent_minimax",
    "holyagent_zai_search",
    "holyagent_zai_reader",
    "holyagent_zai_zread",
  ])
  expect(registered.find((entry) => entry.name === "holyagent_zai_search")?.config).toMatchObject({
    type: "http",
    url: "https://api.z.ai/api/mcp/web_search_prime/mcp",
    headers: { Authorization: "Bearer ${ZAI_API_KEY}" },
    exposure: "deferred",
  })
  // The key's value never appears in a registration: Pi reads the variable itself.
  expect(JSON.stringify(registered)).not.toContain("sk-cp-test")
  expect(JSON.stringify(registered)).not.toContain("zai-test")

  registered.length = 0
  const visual = registerProviderServers(register as never, "reviewer-visual-screen", all, env)
  expect(visual.registered).toEqual(["holyagent_minimax", "holyagent_zai_vision"])

  expect(registerProviderServers(register as never, undefined, all, env).registered).toEqual([])
  expect(
    registerProviderServers(register as never, "worker-implementation", all, env).registered,
  ).toEqual([])

  const missing = registerProviderServers(
    register as never,
    "librarian-lookup",
    [MINIMAX_MCP_SERVER],
    {},
  )
  expect(missing.registered).toEqual([])
  expect(missing.failures).toEqual(["holyagent_minimax: MINIMAX_API_KEY is not set"])
})

const callOf = (launch: unknown, dispatched: { prompt: string; agent: string }) => ({
  prompt: dispatched.prompt,
  subagent_type: dispatched.agent,
  model: (launch as { model: string }).model,
  thinking: (launch as { effort: string }).effort,
})

test("a redispatched Assignment keeps the provider it ran on, the gate accepts it, and it moves with a recorded reason once the provider is exhausted", async () => {
  const f = await fixture(undefined, undefined, "Worker.implementation")
  try {
    // The order's own first provider is cooling down, so the Assignment starts on the other one.
    const probe = await f.dispatch("probe")
    const preferred = providerOf(probe.launch)
    const other = preferred === "kimi-coding" ? "openai-codex" : "kimi-coding"
    await Effect.runPromise(
      recordProviderFailure(f.cwd, f.env, preferred, { status: 429, headers: {} }),
    )
    const first = await f.dispatch("the thread")
    expect(providerOf(first.launch)).toBe(other)
    const id = first.assignment.id
    const record = async () => await Effect.runPromise(readThreadAffinity(f.state, id))
    expect((await record())?.route.provider).toBe(other)
    expect((await record())?.moves).toEqual([])

    // The cooldown ends, so a fresh Assignment would go back to the first provider of the order.
    await rm(join(f.state, "local", "cooldowns", `${preferred}.json`))
    expect(providerOf((await f.dispatch("a new thread")).launch)).toBe(preferred)

    // The next turn of the thread stays where its cache is, and the gate accepts that launch.
    const second = await f.redispatch(id)
    expect(providerOf(second.launch)).toBe(other)
    expect((second.launch as { thread: unknown }).thread).toMatchObject({ state: "kept" })
    expect(
      await Effect.runPromise(
        checkProfileLaunch(callOf(second.launch, second), f.cwd, f.env, CATALOG),
      ),
    ).toBeUndefined()
    expect((await record())?.moves).toEqual([])

    // The provider hits its limit: the thread moves, and the record keeps where from, to and why.
    await Effect.runPromise(
      recordProviderFailure(f.cwd, f.env, other, { status: 429, headers: {} }),
    )
    const third = await f.redispatch(id)
    expect(providerOf(third.launch)).toBe(preferred)
    const outcome = (third.launch as { thread: { state: string; reason: string } }).thread
    expect(outcome.state).toBe("moved")
    expect(outcome.reason).toMatch(/^exhausted: cooling down until .*HTTP 429/)
    const moves = (await record())?.moves
    expect(moves).toHaveLength(1)
    expect(moves?.[0]).toMatchObject({
      from: { provider: other },
      to: { provider: preferred },
      reason: outcome.reason,
    })
    expect(
      await Effect.runPromise(
        checkProfileLaunch(callOf(third.launch, third), f.cwd, f.env, CATALOG),
      ),
    ).toBeUndefined()
  } finally {
    await f.close()
  }
})

const GO_CATALOG = [
  { provider: "minimax", id: "MiniMax-M4" },
  { provider: "opencode-go", id: "minimax-m4" },
]

test("the provider whose quota window resets soonest goes first among equal providers, from the headers the provider sent, and the gate follows", async () => {
  const f = await fixture(["minimax", "opencode-go"], GO_CATALOG, "Worker.implementation")
  try {
    expect(providerOf((await f.dispatch("no reset known")).launch)).toBe("minimax")

    const seen = new Map<string, number>()
    const now = new Date()
    const at = (minutes: number) => String(Math.floor(now.getTime() / 1000) + minutes * 60)
    expect(
      await Effect.runPromise(
        recordProviderQuota(
          f.cwd,
          f.env,
          "minimax",
          { headers: { "x-codex-primary-reset-at": at(240) } },
          seen,
          now,
        ),
      ),
    ).toBe(true)
    // One known reset says nothing about the other provider, so the order still holds.
    expect(providerOf((await f.dispatch("one reset known")).launch)).toBe("minimax")
    expect(
      await Effect.runPromise(
        recordProviderQuota(
          f.cwd,
          f.env,
          "opencode-go",
          { headers: { "x-ratelimit-reset-requests": "60m0s" } },
          seen,
          now,
        ),
      ),
    ).toBe(true)

    const soonest = await f.dispatch("both resets known")
    expect(providerOf(soonest.launch)).toBe("opencode-go")
    expect((soonest.launch as { reason: string }).reason).toContain("the soonest reset goes first")
    expect(
      await Effect.runPromise(
        checkProfileLaunch(callOf(soonest.launch, soonest), f.cwd, f.env, GO_CATALOG),
      ),
    ).toBeUndefined()
  } finally {
    await f.close()
  }
})

test("a quota note is written once per reset, and not at all without profile routing or a reset header", async () => {
  const f = await fixture(["minimax", "opencode-go"], GO_CATALOG, "Worker.implementation")
  try {
    const seen = new Map<string, number>()
    const now = new Date()
    const headers = { "x-codex-primary-reset-after-seconds": "3600" }
    const record = (provider: string | undefined, sent: Record<string, string>) =>
      Effect.runPromise(recordProviderQuota(f.cwd, f.env, provider, { headers: sent }, seen, now))
    expect(await record("minimax", headers)).toBe(true)
    expect(await record("minimax", headers)).toBe(false)
    expect(await record("minimax", { "content-type": "application/json" })).toBe(false)
    expect(await record(undefined, headers)).toBe(false)
    expect(await Bun.file(join(f.state, "local", "quota", "minimax.json")).json()).toMatchObject({
      provider: "minimax",
      source: "x-codex-primary-reset-after-seconds",
    })
    await writeFile(join(f.cwd, ".holyagent", "config.json"), JSON.stringify({ pi: {} }))
    expect(await record("opencode-go", headers)).toBe(false)
  } finally {
    await f.close()
  }
})

test("a failover launch the gate accepts becomes the thread's route, so its next dispatch stays there", async () => {
  const f = await fixture(undefined, undefined, "Worker.implementation")
  try {
    const first = await f.dispatch("the thread")
    const preferred = providerOf(first.launch)
    const [next] = (first.launch as { fallbacks: ReadonlyArray<{ provider: string }> }).fallbacks
    if (next === undefined) throw new Error("no fallback")
    const id = first.assignment.id
    const record = async () => await Effect.runPromise(readThreadAffinity(f.state, id))
    expect((await record())?.route.provider).toBe(preferred)

    // The provider hits its limit after the dispatch; Pi launches the next route of the chain.
    await Effect.runPromise(
      recordProviderFailure(f.cwd, f.env, preferred, { status: 429, headers: {} }),
    )
    expect(
      await Effect.runPromise(checkProfileLaunch(callOf(next, first), f.cwd, f.env, CATALOG)),
    ).toBeUndefined()
    const moved = await record()
    expect(moved?.route.provider).toBe(next.provider)
    expect(moved?.moves).toHaveLength(1)
    expect(moved?.moves[0]).toMatchObject({
      from: { provider: preferred },
      to: { provider: next.provider },
      reason: expect.stringMatching(/^exhausted: cooling down until .*HTTP 429/),
    })

    // The cooldown ends: the thread stays where the launch put it, not on the order's first.
    await rm(join(f.state, "local", "cooldowns", `${preferred}.json`))
    const again = await f.redispatch(id)
    expect(providerOf(again.launch)).toBe(next.provider)
    expect((again.launch as { thread: unknown }).thread).toMatchObject({ state: "kept" })

    // A launch the gate refuses writes nothing.
    await Effect.runPromise(
      recordProviderFailure(f.cwd, f.env, next.provider, { status: 429, headers: {} }),
    )
    const before = await record()
    expect(
      await Effect.runPromise(checkProfileLaunch(callOf(next, again), f.cwd, f.env, CATALOG)),
    ).toContain("does not match the first eligible route")
    expect(await record()).toEqual(before)
  } finally {
    await f.close()
  }
})

test("a dispatch under the Claude host, which routes nothing, writes no affinity record", async () => {
  const f = await fixture(undefined, undefined, "Worker.implementation")
  try {
    const context = await Effect.runPromise(
      makeContext({
        cwd: f.cwd,
        env: { ...f.env, HOLYAGENT_ROUTING_PROFILE: "normal" },
        host: "claude",
        authorize: () => true,
        deferRouting: true,
      }),
    )
    const dispatched = await Effect.runPromise(
      assignment.dispatch(context, {
        roleTask: "Worker.implementation",
        objective: "claude host",
        ownershipPaths: ["src/claude-host"],
        criteria: [{ text: "checked", blocking: true, dimension: "behavior" }],
      }),
    )
    expect(dispatched.assignment.id).toBeDefined()
    expect(await Effect.runPromise(readThreadAffinity(f.state, dispatched.assignment.id))).toBe(
      undefined,
    )
    expect(await Bun.file(join(f.state, "local", "affinity")).exists()).toBe(false)
  } finally {
    await f.close()
  }
})
