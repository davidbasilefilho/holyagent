import { expect, test } from "bun:test"
import { spawnSync } from "node:child_process"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { assignment, intent, makeContext } from "@holyagent/core"
import { Effect } from "effect"

import { MINIMAX_MCP_SERVER, ZAI_MCP_SERVERS } from "../../../runtime/src/config/capabilities.ts"
import {
  authenticatedPiModels,
  checkProfileLaunch,
  recordProviderFailure,
} from "../src/profile-gate.ts"
import { registerProviderServers } from "../src/provider-mcp.ts"

const CATALOG = [
  { provider: "kimi-coding", id: "kimi-for-coding" },
  { provider: "kimi-coding", id: "k3.1-pro" },
  { provider: "openai-codex", id: "gpt-6.2-sol" },
  { provider: "openai-codex", id: "gpt-6.1-terra" },
  { provider: "openai-codex", id: "gpt-6-luna" },
]

const fixture = async () => {
  const cwd = await mkdtemp(join(tmpdir(), "holyagent-failover-"))
  if (spawnSync("git", ["-C", cwd, "rev-parse", "--show-toplevel"]).status === 0)
    throw new Error("fixture is inside a git worktree")
  const env = { HOME: cwd }
  const context = await Effect.runPromise(
    makeContext({ cwd, env, host: "pi", authorize: () => true, deferRouting: true }),
  )
  await Effect.runPromise(intent.create(context, { objective: "failover fixture" }))
  await writeFile(
    join(cwd, ".holyagent", "config.json"),
    JSON.stringify({ pi: { providers: ["kimi-coding-global", "openai-codex"] } }),
  )
  const dispatch = (objective: string) =>
    Effect.runPromise(
      assignment.dispatch(
        { ...context, piModels: () => Effect.succeed(CATALOG) },
        {
          roleTask: "Reviewer.testing",
          objective,
          criteria: [{ text: "checked", blocking: true, dimension: "behavior" }],
        },
      ),
    )
  return { cwd, env, dispatch, close: () => rm(cwd, { recursive: true, force: true }) }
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
