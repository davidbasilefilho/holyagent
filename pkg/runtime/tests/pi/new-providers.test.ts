import { describe, expect, test } from "bun:test"

import {
  enabledCapabilities,
  MINIMAX_MCP_SERVER,
  ZAI_MCP_SERVERS,
} from "@holyagent/core/config/capabilities.ts"
import { Config } from "@holyagent/core/config/schema.ts"
import { RoleTask } from "@holyagent/core/domain/route.ts"
import { enabledPiProviders, rootModelSettings, routeModel } from "@holyagent/core/pi/provider.ts"
import { toolArgs } from "@holyagent/core/pi/tools.ts"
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

  test("search tools reach the readers, image tools the agents that inspect, and never the root", async () => {
    const config = await withProviders(["minimax", "zai"])
    const reader = toolArgs(config, "reader").tools
    expect(reader).toContain("mcp__holyagent_minimax__web_search")
    expect(reader).toContain("mcp__holyagent_zai_search__*")
    expect(reader).toContain("mcp__holyagent_zai_reader__*")
    expect(reader).toContain("mcp__holyagent_zai_zread__*")
    expect(reader).not.toContain("mcp__holyagent_minimax__understand_image")
    const visual = toolArgs(config, "inspector").tools
    expect(visual).toContain("mcp__holyagent_minimax__understand_image")
    expect(visual).toContain("mcp__holyagent_zai_vision__*")
    expect(
      toolArgs(config, "writer").tools.some((tool) => tool.includes("holyagent_minimax")),
    ).toBe(false)
    const root = toolArgs(config, "root")
    for (const server of [MINIMAX_MCP_SERVER, ...ZAI_MCP_SERVERS])
      expect(root.excludeTools).toContain(`mcp__${server.name}__*`)
  })

  test("web off or MCP off withholds the search tools; no provider, no tools", async () => {
    const off = await decode({ pi: { providers: ["minimax"], features: { web: false } } })
    expect(toolArgs(off, "reader").tools.join(",")).not.toContain("holyagent_minimax__web_search")
    const noMcp = await decode({ pi: { providers: ["minimax"], features: { mcp: false } } })
    expect(toolArgs(noMcp, "reader").tools.join(",")).not.toContain("holyagent_minimax")
    const kimi = await decode({ pi: { providers: ["kimi-coding-global"] } })
    expect(toolArgs(kimi, "reader").tools.join(",")).not.toContain("holyagent_")
  })
})
