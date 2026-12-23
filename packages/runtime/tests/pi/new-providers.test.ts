import { describe, expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import {
  CAPABILITIES,
  enabledCapabilities,
  MINIMAX_MCP_SERVER,
  ZAI_MCP_SERVERS,
} from "@holyagent/core/config/capabilities.ts"
import { Config, PROVIDER_ROUTES, PiProvider } from "@holyagent/core/config/schema.ts"
import { RoleTask } from "@holyagent/core/domain/route.ts"
import {
  enabledPiProviders,
  PROVIDERS,
  rootModelSettings,
  routeModel,
} from "@holyagent/core/pi/provider.ts"
import { toolArgs } from "@holyagent/core/pi/tools.ts"
import {
  activeCooldowns,
  classifyProviderFailure,
  MAX_COOLDOWN_MINUTES,
  writeProviderCooldown,
} from "@holyagent/core/state/cooldowns.ts"
import { Effect, Schema } from "effect"

const decode = (value: unknown) =>
  Effect.runPromise(Schema.decodeUnknownEffect(Config, { onExcessProperty: "error" })(value))

/** Each new provider with its Pi id and the only two models its table may use (strong, flash). */
const NEW = {
  minimax: { id: "minimax", models: ["MiniMax-M4", "MiniMax-M3.1-Flash"] },
  zai: { id: "zai", models: ["glm-5.4", "glm-5.3-flash"] },
  "opencode-go": {
    id: "opencode-go",
    models: ["minimax-m4", "minimax-m3.1-flash", "glm-5.4", "glm-5.3-flash"],
  },
} as const

describe.each(Object.entries(NEW))("the %s provider's route table", (name, { id, models }) => {
  const provider = name as keyof typeof NEW

  test("has a row for the root and all 18 specialists, on its strong and flash models only", () => {
    const table = PROVIDER_ROUTES[provider]
    expect(Object.keys(table).toSorted()).toEqual(["root", ...RoleTask.literals].toSorted())
    for (const row of Object.values(table))
      expect(models as ReadonlyArray<string>).toContain(row.model)
    expect(PROVIDERS[provider].id).toBe(id)
  })

  test("is selectable alone and resolves every row under its Pi id", async () => {
    const config = await decode({ pi: { providers: [provider] } })
    expect(enabledPiProviders(config)).toEqual([provider])
    for (const key of ["root", ...RoleTask.literals] as const) {
      const route = routeModel(config, key)
      expect(route.provider).toBe(id)
      expect(models as ReadonlyArray<string>).toContain(route.model)
    }
    expect(rootModelSettings(config)?.defaultProvider).toBe(id)
  })

  test("is selectable beside Kimi", async () => {
    const mixed = await decode({ pi: { providers: ["kimi-coding-global", provider] } })
    expect(enabledPiProviders(mixed)).toContain(provider)
    expect(PiProvider.literals).toContain(provider)
  })
})

describe("the orchestration order (the root's provider)", () => {
  test("MiniMax leads Z.ai and Kimi, whatever the written order, Codex leads MiniMax and Z.ai leads Kimi", async () => {
    for (const [providers, root] of [
      [["kimi-coding-global", "minimax"], "minimax"],
      [["zai", "minimax"], "minimax"],
      [["kimi-coding-global", "zai"], "zai"],
      [["kimi-coding-global", "openai-codex", "minimax"], "openai-codex"],
    ] as const) {
      const config = await decode({ pi: { providers } })
      expect(rootModelSettings(config)?.defaultProvider).toBe(root)
    }
    const config = await decode({ pi: { providers: ["kimi-coding-global", "minimax"] } })
    expect(enabledPiProviders(config)).toEqual(["minimax", "kimi-coding-global"])
    expect(rootModelSettings(config)).toMatchObject({
      defaultProvider: "minimax",
      defaultModel: "MiniMax-M4",
    })
  })
})

describe("provider MCP capabilities", () => {
  const withProviders = async (providers: ReadonlyArray<string>) => decode({ pi: { providers } })

  test("MiniMax's official Token Plan server is pinned, runs through uvx and reads its key from the environment", () => {
    expect(MINIMAX_MCP_SERVER.transport).toMatchObject({
      type: "stdio",
      command: "uvx",
      env: { MINIMAX_API_KEY: "${MINIMAX_API_KEY}", MINIMAX_API_HOST: "https://api.minimax.io" },
    })
    const args =
      MINIMAX_MCP_SERVER.transport.type === "stdio" ? MINIMAX_MCP_SERVER.transport.args : []
    expect(args.join(" ")).toMatch(
      /--from minimax-coding-plan-mcp>=\d+\.\d+\.\d+,<\d+\.\d+\.\d+ minimax-coding-plan-mcp$/,
    )
  })

  test("Z.ai's four official servers are its Vision package and its three remote endpoints, with the key as a bearer token", () => {
    expect(ZAI_MCP_SERVERS.map((server) => server.transport.type)).toEqual([
      "stdio",
      "http",
      "http",
      "http",
    ])
    const urls = ZAI_MCP_SERVERS.flatMap((server) =>
      server.transport.type === "http" ? [server.transport.url] : [],
    )
    expect(urls).toEqual([
      "https://api.z.ai/api/mcp/web_search_prime/mcp",
      "https://api.z.ai/api/mcp/web_reader/mcp",
      "https://api.z.ai/api/mcp/zread/mcp",
    ])
    for (const server of ZAI_MCP_SERVERS)
      if (server.transport.type === "http")
        expect(server.transport.headers).toEqual({ Authorization: "Bearer ${ZAI_API_KEY}" })
    const vision = ZAI_MCP_SERVERS[0]?.transport
    expect(vision).toMatchObject({ command: "npx", env: { Z_AI_MODE: "ZAI" } })
    expect(vision?.type === "stdio" ? vision.args.join(" ") : "").toMatch(
      /@z_ai\/mcp-server@\d+(?:\.\d+){0,2}$/,
    )
  })

  test("each capability is active only while its provider is enabled, in a single or a mixed config", async () => {
    const names = async (providers: ReadonlyArray<string>) => {
      const config = await withProviders(providers)
      return enabledCapabilities(config.pi.features, { providers: enabledPiProviders(config) })
        .map((capability) => capability.name)
        .filter((name) => name.endsWith("-mcp"))
    }
    expect(await names(["kimi-coding-global"])).toEqual([])
    expect(await names(["minimax"])).toEqual(["minimax-mcp"])
    expect(await names(["zai"])).toEqual(["zai-mcp"])
    expect(await names(["opencode-go"])).toEqual([])
    expect(await names(["kimi-coding-global", "zai", "minimax"])).toEqual([
      "minimax-mcp",
      "zai-mcp",
    ])
  })

  test("search tools reach the specialists with the Search capability, image tools those that inspect, and never the root", async () => {
    const config = await withProviders(["minimax", "zai"])
    const librarian = toolArgs(config, "Librarian.research").tools
    expect(librarian).toContain("mcp__holyagent_minimax__web_search")
    expect(librarian).toContain("mcp__holyagent_zai_search__*")
    expect(librarian).toContain("mcp__holyagent_zai_reader__*")
    expect(librarian).toContain("mcp__holyagent_zai_zread__*")
    expect(librarian).not.toContain("mcp__holyagent_minimax__understand_image")
    const visual = toolArgs(config, "Reviewer.visual").tools
    expect(visual).toContain("mcp__holyagent_minimax__understand_image")
    expect(visual).toContain("mcp__holyagent_zai_vision__*")
    expect(
      toolArgs(config, "Worker.implementation").tools.some((tool) =>
        tool.includes("holyagent_minimax"),
      ),
    ).toBe(false)
    const root = toolArgs(config, "root")
    for (const server of [MINIMAX_MCP_SERVER, ...ZAI_MCP_SERVERS])
      expect(root.excludeTools).toContain(`mcp__${server.name}__*`)
  })

  test("web off or MCP off withholds the search tools; no provider, no tools", async () => {
    const off = await decode({ pi: { providers: ["minimax"], features: { web: false } } })
    expect(toolArgs(off, "Librarian.research").tools.join(",")).not.toContain(
      "holyagent_minimax__web_search",
    )
    const noMcp = await decode({ pi: { providers: ["minimax"], features: { mcp: false } } })
    expect(toolArgs(noMcp, "Librarian.research").tools.join(",")).not.toContain("holyagent_minimax")
    const kimi = await decode({ pi: { providers: ["kimi-coding-global"] } })
    expect(toolArgs(kimi, "Librarian.research").tools.join(",")).not.toContain("holyagent_")
  })

  test("every provider capability needs its key variable and names no community wrapper", () => {
    for (const name of ["minimax-mcp", "zai-mcp"]) {
      const capability = CAPABILITIES.find((entry) => entry.name === name)
      expect(capability).toBeDefined()
      const needs =
        capability?.forms.normal && "needs" in capability.forms.normal
          ? (capability.forms.normal.needs ?? [])
          : []
      expect(needs.some((need) => need.kind === "env")).toBe(true)
      expect(JSON.stringify(capability)).not.toMatch(/imsus|pi-zai-mcp|thesethrose|groeponline/)
    }
  })
})

describe("provider cooldowns", () => {
  const now = new Date("2026-12-07T12:00:00.000Z")

  test("401, 402 and 429 cool a provider down, any other status does not", () => {
    const at = (status: number, headers: Record<string, string> = {}) =>
      classifyProviderFailure("minimax", { status, headers }, now)
    expect(at(429)).toMatchObject({ until: "2026-12-07T12:15:00.000Z", status: 429 })
    expect(at(402)).toMatchObject({ until: "2026-12-07T12:30:00.000Z" })
    expect(at(401)).toMatchObject({ until: "2026-12-07T13:00:00.000Z" })
    expect(at(401)?.reason).toContain("sign in again")
    for (const status of [200, 400, 403, 404, 500, 503]) expect(at(status)).toBeUndefined()
  })

  test("Retry-After sets the wait, capped at the longest plan window", () => {
    const retry = (value: string) =>
      classifyProviderFailure("zai", { status: 429, headers: { "Retry-After": value } }, now)
    expect(retry("600")?.until).toBe("2026-12-07T12:10:00.000Z")
    expect(Date.parse(retry("999999")?.until ?? "") - now.getTime()).toBe(
      MAX_COOLDOWN_MINUTES * 60_000,
    )
    expect(retry("soon")?.until).toBe("2026-12-07T12:15:00.000Z")
  })

  test("Retry-After in HTTP-date form sets the wait; a past date, a bare decimal or a non-text value leaves the default", () => {
    const retry = (value: unknown) =>
      classifyProviderFailure(
        "zai",
        { status: 429, headers: { "retry-after": value as string } },
        now,
      )
    expect(retry("Mon, 07 Dec 2026 12:20:00 GMT")?.until).toBe("2026-12-07T12:20:00.000Z")
    expect(retry("2026-12-07T13:00:00Z")?.until).toBe("2026-12-07T13:00:00.000Z")
    expect(retry("Mon, 07 Dec 2026 11:00:00 GMT")?.until).toBe("2026-12-07T12:15:00.000Z")
    expect(retry("30.5")?.until).toBe("2026-12-07T12:15:00.000Z")
    expect(retry(30)?.until).toBe("2026-12-07T12:15:00.000Z")
    expect(retry(["30"])?.until).toBe("2026-12-07T12:15:00.000Z")
    expect(Date.parse(retry("Tue, 08 Dec 2026 12:00:00 GMT")?.until ?? "") - now.getTime()).toBe(
      MAX_COOLDOWN_MINUTES * 60_000,
    )
  })

  test("a later cooldown never shortens an earlier, longer one", async () => {
    const directory = await mkdtemp(join(tmpdir(), "holyagent-cooldown-"))
    try {
      const failure = (status: number, headers: Record<string, string>, at: Date) => {
        const cooldown = classifyProviderFailure("zai", { status, headers }, at)
        if (cooldown === undefined) throw new Error("no cooldown")
        return cooldown
      }
      await Effect.runPromise(
        writeProviderCooldown(directory, failure(429, { "retry-after": "7200" }, now)),
      )
      // A 429 a minute later names no wait: its default fifteen minutes end long before the first.
      await Effect.runPromise(
        writeProviderCooldown(directory, failure(429, {}, new Date(now.getTime() + 60_000))),
      )
      const [held] = await Effect.runPromise(
        activeCooldowns(directory, new Date(now.getTime() + 120_000)),
      )
      expect(held?.until).toBe("2026-12-07T14:00:00.000Z")
      // One that lasts longer replaces it.
      await Effect.runPromise(
        writeProviderCooldown(
          directory,
          failure(429, { "retry-after": "10800" }, new Date(now.getTime() + 60_000)),
        ),
      )
      const [longer] = await Effect.runPromise(
        activeCooldowns(directory, new Date(now.getTime() + 120_000)),
      )
      expect(longer?.until).toBe("2026-12-07T15:01:00.000Z")
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })

  test("a recorded cooldown is read until it expires, and a damaged file blocks nothing", async () => {
    const directory = await mkdtemp(join(tmpdir(), "holyagent-cooldown-"))
    try {
      const cooldown = classifyProviderFailure("minimax", { status: 429, headers: {} }, now)
      if (cooldown === undefined) throw new Error("no cooldown")
      await Effect.runPromise(writeProviderCooldown(directory, cooldown))
      await Bun.write(join(directory, "local", "cooldowns", "broken.json"), "{not json")
      const during = await Effect.runPromise(
        activeCooldowns(directory, new Date(now.getTime() + 60_000)),
      )
      expect(during.map((entry) => entry.provider)).toEqual(["minimax"])
      const after = await Effect.runPromise(
        activeCooldowns(directory, new Date(now.getTime() + 16 * 60_000)),
      )
      expect(after).toEqual([])
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })
})
