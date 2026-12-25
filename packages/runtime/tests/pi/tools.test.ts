import { describe, expect, test } from "bun:test"

import {
  BROWSE_TOOLS,
  BROWSER_USE_ALL_TOOLS,
  BROWSER_USE_TOOLS,
  CUA_DRIVER_NAMESPACE,
  LEGACY_COMPUTER_USE_TOOLS,
  T3_PREVIEW_TOOLS,
} from "@holyagent/core/config/capabilities.ts"
import { piPackages } from "@holyagent/core/config/packages.ts"
import { piPackageSource } from "@holyagent/core/config/pi-packages.ts"
import type { Config } from "@holyagent/core/config/schema.ts"
import { RoleTask, routeFor } from "@holyagent/core/domain/route.ts"
import {
  BILLION_CONTEXT_GUARDRAILS_FILE,
  BILLION_CONTEXT_GUARDRAILS_OFF,
} from "@holyagent/core/pi/bash/guardrails.ts"
import { type ProviderProfile, PROVIDERS } from "@holyagent/core/pi/provider.ts"
import {
  allToolArgs,
  BILLION_CONTEXT_FILE,
  CODEMODE_MAX_WORKERS_ENV,
  COMPUTER_USE_TOOLS,
  isDeactivatedT3Tool,
  PI_FFF_FILE,
  PI_SETTINGS_FILE,
  POWERSHELL_ENTRY,
  rootActiveTools,
  SUBAGENTS_SETTINGS_FILE,
  T3_VISUAL_TOOLS,
  toolArgs,
  toolMatches,
  toolSettings,
} from "@holyagent/core/pi/tools.ts"

import { DEFAULT_CONFIG } from "../config/defaults.ts"

const withFeatures = (features: Partial<Config["pi"]["features"]>): Config => ({
  ...DEFAULT_CONFIG,
  pi: { ...DEFAULT_CONFIG.pi, features: { ...DEFAULT_CONFIG.pi.features, ...features } },
})

/** A provider whose extension offers no web tools, to try the fallback. */
const NO_WEB_PROVIDER: ProviderProfile = { ...PROVIDERS["kimi-coding-global"], webTools: [] }

const READ = ["read", "grep", "find", "ls", "multi_grep", "ffgrep", "fffind", "fff-multi-grep"]
const MOONSHOT = ["moonshot_search", "moonshot_fetch"]
// What @ff-labs/pi-fff registers, under Pi's own names in override mode and under its own otherwise
// (the default mode, --fff-mode, PI_FFF_MODE, a working directory it does not index); every role has them.
const FFF_TOOLS = ["grep", "find", "multi_grep", "ffgrep", "fffind", "fff-multi-grep"]
const WEB_KIT = ["web_search", "web_fetch"]
// Pi offers `powershell` beside `bash` on Windows; a role has both or neither.
const SHELLS = ["bash", "powershell"]

/** The decided `--tools` allowlist of each specialist with the default config, before `codemode`. */
const EXPECTED: Readonly<Record<RoleTask, ReadonlyArray<string>>> = {
  "Explorer.map": READ,
  "Explorer.lookup": READ,
  "Explorer.trace": READ,
  "Librarian.lookup": [...READ, ...MOONSHOT],
  "Librarian.research": [...READ, ...MOONSHOT],
  "Worker.mechanical": [...READ, "write", "edit", ...SHELLS],
  "Worker.implementation": [...READ, "write", "edit", ...SHELLS],
  "Worker.integration": [...READ, "write", "edit", ...SHELLS],
  "Worker.debugging": [...READ, "write", "edit", ...SHELLS],
  "Worker.operations": [...READ, ...SHELLS],
  "Worker.validation": [...READ, ...SHELLS],
  "Worker.visual": [...READ, "write", "edit", ...SHELLS, ...T3_VISUAL_TOOLS, ...COMPUTER_USE_TOOLS],
  "Reviewer.visual": [...READ, ...T3_VISUAL_TOOLS, ...COMPUTER_USE_TOOLS],
  "Reviewer.code": [...READ, ...SHELLS],
  "Reviewer.testing": [...READ, ...SHELLS],
  "Reviewer.audit": READ,
  "Reviewer.security": READ,
  "Reviewer.artifact": READ,
}

describe("toolArgs for the specialists", () => {
  test.each(RoleTask.literals)("%s gets the decided allowlist", (role) => {
    expect(toolArgs(DEFAULT_CONFIG, role).tools).toEqual([...EXPECTED[role], "codemode"])
  })

  test("the write tools a role lacks are excluded, and only those", () => {
    for (const role of RoleTask.literals) {
      const { tools, excludeTools } = toolArgs(DEFAULT_CONFIG, role)
      expect(excludeTools).toEqual(
        ["write", "edit", ...SHELLS].filter((tool) => !tools.includes(tool)),
      )
    }
    expect(toolArgs(DEFAULT_CONFIG, "Explorer.map").excludeTools).toEqual([
      "write",
      "edit",
      ...SHELLS,
    ])
    expect(toolArgs(DEFAULT_CONFIG, "Worker.validation").excludeTools).toEqual(["write", "edit"])
    expect(toolArgs(DEFAULT_CONFIG, "Worker.implementation").excludeTools).toEqual([])
  })

  test("argv renders --tools, then --exclude-tools only when something is excluded", () => {
    expect(toolArgs(DEFAULT_CONFIG, "Explorer.map").argv).toEqual([
      "--tools",
      "read,grep,find,ls,multi_grep,ffgrep,fffind,fff-multi-grep,codemode",
      "--exclude-tools",
      "write,edit,bash,powershell",
    ])
    expect(toolArgs(DEFAULT_CONFIG, "Worker.implementation").argv).toEqual([
      "--tools",
      "read,grep,find,ls,multi_grep,ffgrep,fffind,fff-multi-grep,write,edit,bash,powershell,codemode",
    ])
  })
})

describe("toolArgs for the root", () => {
  test("keeps ordinary edits and excludes computer-use and web tools", () => {
    expect(toolArgs(DEFAULT_CONFIG, "root")).toEqual({
      tools: ["+codemode", ...FFF_TOOLS.map((name) => `+${name}`)],
      excludeTools: [
        CUA_DRIVER_NAMESPACE,
        ...LEGACY_COMPUTER_USE_TOOLS,
        ...BROWSE_TOOLS,
        ...BROWSER_USE_ALL_TOOLS,
        ...MOONSHOT,
      ],
      noMcp: false,
      env: { PI_CODEMODE_MAX_WORKERS: "4", ...BILLION_CONTEXT_GUARDRAILS_OFF },
      argv: [
        "--tools",
        "+codemode,+grep,+find,+multi_grep,+ffgrep,+fffind,+fff-multi-grep",
        "--exclude-tools",
        "mcp__holyagent_cua_driver__*,computer_use_*,mcp__browse__*,mcp__browser_use__*,moonshot_search,moonshot_fetch",
      ],
    })
  })

  test("excludes the computer-use tools only while pi.features.computerUse is on", () => {
    const on = toolArgs(
      withFeatures({ computerUse: true, fff: false, browserUse: false, web: false }),
      "root",
    )
    const off = toolArgs(
      withFeatures({ computerUse: false, fff: false, browserUse: false, web: false }),
      "root",
    )
    expect(on.excludeTools).toEqual([CUA_DRIVER_NAMESPACE, ...LEGACY_COMPUTER_USE_TOOLS])
    expect(off.excludeTools).toEqual([])
  })

  test("excludes the tools of the web choice: pi-web-kit, the provider's, or none", () => {
    const exclusions = (web: Config["pi"]["features"]["web"], profile?: ProviderProfile) =>
      toolArgs(
        withFeatures({ computerUse: false, fff: false, browserUse: false, web }),
        "root",
        profile,
      ).excludeTools
    expect(exclusions("pi-web-kit")).toEqual([...MOONSHOT, ...WEB_KIT])
    expect(exclusions("provider", PROVIDERS["kimi-coding-global"])).toEqual([...MOONSHOT])
    expect(exclusions("provider", NO_WEB_PROVIDER)).toEqual([...MOONSHOT])
    expect(exclusions(false)).toEqual([])
  })

  test("allows the FFF tools for root and specialists only while the capability is on", () => {
    const on = toolArgs(
      withFeatures({ fff: true, computerUse: false, browserUse: false, web: false }),
      "root",
    )
    const off = toolArgs(
      withFeatures({ fff: false, computerUse: false, browserUse: false, web: false }),
      "root",
    )
    expect(on.excludeTools).toEqual([])
    expect(on.tools).toEqual(["+codemode", ...FFF_TOOLS.map((name) => `+${name}`)])
    expect(off.tools).toEqual(["+codemode"])
    expect(off.excludeTools).toEqual([])
    for (const role of RoleTask.literals)
      expect(toolArgs(DEFAULT_CONFIG, role).tools).toEqual([
        ...toolArgs(withFeatures({ fff: false }), role).tools.slice(0, 4),
        ...FFF_TOOLS.filter((name) => name !== "grep" && name !== "find"),
        ...toolArgs(withFeatures({ fff: false }), role).tools.slice(4),
      ])
  })

  test("the worker cap follows pi.codemode.maxWorkers for the root and every specialist", () => {
    const config: Config = {
      ...DEFAULT_CONFIG,
      pi: { ...DEFAULT_CONFIG.pi, codemode: { ...DEFAULT_CONFIG.pi.codemode, maxWorkers: 7 } },
    }
    for (const args of Object.values(allToolArgs(config))) {
      expect(args.env[CODEMODE_MAX_WORKERS_ENV]).toBe("7")
    }
  })
})

describe("the web tools of the Librarian roles", () => {
  test("a root provider without native search does not silently select fallback", () => {
    expect(toolArgs(DEFAULT_CONFIG, "Librarian.lookup", NO_WEB_PROVIDER).tools).toEqual([
      ...READ,
      ...MOONSHOT,
      "codemode",
    ])
    expect(piPackages(DEFAULT_CONFIG, NO_WEB_PROVIDER)).not.toContain(piPackageSource("pi-web-kit"))
  })

  test("pi-web-kit selected in config.json is loaded and its tools are named", () => {
    const config = withFeatures({ web: "pi-web-kit" })
    expect(toolArgs(config, "Librarian.research").tools).toEqual([
      ...READ,
      ...MOONSHOT,
      ...WEB_KIT,
      "codemode",
    ])
    expect(piPackages(config)).toContain(piPackageSource("pi-web-kit"))
  })

  test("web off gives the Librarian roles no web tool and loads no web package", () => {
    const config = withFeatures({ web: false })
    expect(toolArgs(config, "Librarian.research").tools).toEqual([...READ, "codemode"])
    expect(piPackages(config)).not.toContain(piPackageSource("pi-web-kit"))
  })
})

describe("the feature switches and the tool arguments", () => {
  test("mcp off starts every process with --no-mcp and names no MCP tool for the visual roles", () => {
    const config = withFeatures({ mcp: false })
    for (const args of Object.values(allToolArgs(config))) {
      expect(args.noMcp).toBe(true)
      expect(args.argv.at(-1)).toBe("--no-mcp")
      expect(args.tools.some((tool) => tool.startsWith("mcp__"))).toBe(false)
    }
    expect(toolArgs(config, "Reviewer.visual").tools).toEqual([...READ, "codemode"])
  })

  test("computerUse off drops the computer-use tools and its package, and nothing else", () => {
    const config = withFeatures({ computerUse: false })
    expect(toolArgs(config, "Worker.visual").tools).toEqual([
      ...READ,
      "write",
      "edit",
      ...SHELLS,
      ...T3_VISUAL_TOOLS,
      "codemode",
    ])
    expect(toolArgs(config, "Reviewer.visual").tools).toEqual([
      ...READ,
      ...T3_VISUAL_TOOLS,
      "codemode",
    ])
    expect(piPackages(config)).not.toContain("npm:@amaster.ai/pi-computer-use@0.1.38")
  })

  test("todo, ask and processes are the root's by default selection and add no specialist tool", () => {
    const off = withFeatures({ todo: false, ask: false, processes: false })
    expect(allToolArgs(off)).toEqual(allToolArgs(DEFAULT_CONFIG))
    expect(piPackages(off)).toEqual(
      piPackages(DEFAULT_CONFIG).filter(
        (source) => !/rpiv-todo|rpiv-ask-user-question|pi-processes/.test(source),
      ),
    )
  })
})

describe("toolSettings", () => {
  test("the default config leaves provider settings alone and yields other capability settings", () => {
    expect(toolSettings(DEFAULT_CONFIG)).toEqual([
      { file: PI_SETTINGS_FILE, content: { codemode: { mode: "only" } } },
      {
        file: "~/.pi/agent/subagents.json",
        content: { disableDefaultAgents: true, fallbackSubagent: "none" },
      },
      { file: BILLION_CONTEXT_FILE, content: { pi: { subagents: false } } },
      {
        file: BILLION_CONTEXT_FILE,
        content: BILLION_CONTEXT_GUARDRAILS_FILE,
        whileOn: "contextCompression",
        revertWhenOff: true,
      },
      {
        file: PI_FFF_FILE,
        content: { mode: "override", enableHomeDirScanning: false },
        revertWhenOff: true,
      },
    ])
  })

  test("fff uses override mode without scanning home or setting followSymlinks", () => {
    const patches = (config: Config, platform?: string) =>
      toolSettings(config, undefined, "normal", platform).filter((p) => p.file === PI_FFF_FILE)
    expect(patches(DEFAULT_CONFIG, "linux-x64")).toEqual([
      {
        file: PI_FFF_FILE,
        content: { mode: "override", enableHomeDirScanning: false },
        revertWhenOff: true,
      },
    ])
    expect(patches(withFeatures({ fff: false }), "linux-x64")).toEqual([])
    expect(patches(DEFAULT_CONFIG, "freebsd-x64")).toEqual([])
    expect(patches(DEFAULT_CONFIG, "linux-riscv64")).toEqual([])
  })

  test("the codemode mode in Pi's settings follows pi.codemode.mode", () => {
    const config: Config = {
      ...DEFAULT_CONFIG,
      pi: { ...DEFAULT_CONFIG.pi, codemode: { ...DEFAULT_CONFIG.pi.codemode, mode: "on" } },
    }
    expect(toolSettings(config)).toContainEqual({
      file: PI_SETTINGS_FILE,
      content: { codemode: { mode: "on" } },
    })
  })

  test.each([
    ["subagents", SUBAGENTS_SETTINGS_FILE],
    ["contextCompression", BILLION_CONTEXT_FILE],
  ] as const)("%s off writes no settings of its package, which is not loaded", (feature, file) => {
    const files = toolSettings(withFeatures({ [feature]: false })).map((p) => p.file)
    expect(files).not.toContain(file)
  })

  test("no web mode writes the provider's optional tool settings", () => {
    const providerFile = PROVIDERS["kimi-coding-global"].toolsFile ?? ""
    const files = (config: Config, profile?: ProviderProfile) =>
      toolSettings(config, profile).map((patch) => patch.file)
    expect(files(DEFAULT_CONFIG)).not.toContain(providerFile)
    expect(files(withFeatures({ web: "pi-web-kit" }))).not.toContain(providerFile)
    expect(files(withFeatures({ web: false }))).not.toContain(providerFile)
    expect(files(DEFAULT_CONFIG, NO_WEB_PROVIDER)).not.toContain(providerFile)
  })

  test("pi.enable false writes nothing", () => {
    const off: Config = { ...DEFAULT_CONFIG, pi: { ...DEFAULT_CONFIG.pi, enable: false } }
    expect(toolSettings(off)).toEqual([])
  })
})

describe("POWERSHELL_ENTRY", () => {
  test("adds powershell to the root's tools unless the root excludes it", () => {
    const root = toolArgs(DEFAULT_CONFIG, "root")
    const withShell = { ...root, tools: [...root.tools, POWERSHELL_ENTRY] }
    const active = ["read", "bash"]
    expect(rootActiveTools(withShell, active, ["read", "bash", "powershell"])).toEqual([
      "read",
      "bash",
      "codemode",
      "powershell",
    ])
    expect(rootActiveTools(root, active, ["read", "bash", "powershell"])).toEqual([
      "read",
      "bash",
      "codemode",
    ])
  })
})

describe("rootActiveTools", () => {
  const root = toolArgs(DEFAULT_CONFIG, "root")
  const registered = [
    "read",
    "bash",
    "write",
    "edit",
    "todo",
    "codemode",
    "moonshot_search",
    "moonshot_fetch",
    "computer_use_click",
    "computer_use_type",
    "mcp__t3_code__preview_open",
  ]

  test("toolMatches takes an exact name or a pattern whose * is any run of characters", () => {
    expect(toolMatches("write", "write")).toBe(true)
    expect(toolMatches("write", "rewrite")).toBe(false)
    expect(toolMatches("computer_use_*", "computer_use_click")).toBe(true)
    expect(toolMatches("computer_use_*", "xcomputer_use_click")).toBe(false)
    expect(toolMatches("mcp__t3*code__preview_*", "mcp__t3-code__preview_open")).toBe(true)
    expect(toolMatches("a.b", "axb")).toBe(false)
  })

  test("literal and wildcard policies match both names of known aliases", () => {
    for (const [pattern, original, alias] of [
      ["agent", "Agent", "agent"],
      ["Agent", "Agent", "agent"],
      ["agent*", "Agent", "agent"],
      ["Agent*", "Agent", "agent"],
      ["subagent_*", "SubagentWorkflow", "subagent_workflow"],
      ["Subagent*", "SubagentWorkflow", "subagent_workflow"],
      ["fff_multi_*", "fff-multi-grep", "fff_multi_grep"],
      ["fff-multi-*", "fff-multi-grep", "fff_multi_grep"],
    ]) {
      expect(toolMatches(pattern!, original!)).toBe(true)
      expect(toolMatches(pattern!, alias!)).toBe(true)
    }
    expect(toolMatches("agent*", "AgentOther")).toBe(false)
    expect(toolMatches("subagent_*", "SubagentOther")).toBe(false)
    expect(toolMatches("fff_multi_*", "fff-multi-other")).toBe(false)
  })

  test("alias patterns add and exclude both registered names", () => {
    const names = ["Agent", "agent", "SubagentWorkflow", "subagent_workflow", "other"]
    expect(rootActiveTools({ tools: ["+agent*"], excludeTools: [] }, [], names)).toEqual([
      "Agent",
      "agent",
    ])
    expect(rootActiveTools({ tools: [], excludeTools: ["subagent_*"] }, names, names)).toEqual([
      "Agent",
      "agent",
      "other",
    ])
  })

  test("is the active selection plus the root's tools, minus the excluded ones", () => {
    expect(
      rootActiveTools(
        root,
        ["read", "bash", "write", "edit", "todo", "moonshot_search"],
        registered,
      ),
    ).toEqual(["read", "bash", "write", "edit", "todo", "codemode"])
  })

  test("a pattern in tools adds every registered tool it matches", () => {
    expect(
      rootActiveTools(
        { tools: ["+computer_use_*", "plain"], excludeTools: ["computer_use_type"] },
        ["read"],
        registered,
      ),
    ).toEqual(["read", "computer_use_click", "plain"])
  })

  test("a tool in both the selection and the additions appears once", () => {
    expect(rootActiveTools(root, ["codemode", "read"], registered)).toEqual(["codemode", "read"])
  })
})

describe("the T3 Code tools the root keeps off", () => {
  const KEPT = [
    "html_render",
    "html_preview",
    "preview_open",
    "preview_snapshot",
    "t3_preview_open",
    "device_list",
    "device_tap",
  ]
  const DROPPED = [
    "orchestrator_capabilities",
    "delegate_task",
    "task_status",
    "task_cancel",
    "create_threads",
    "t3_thread_list",
    "t3_thread_send",
    "schedule_task",
    "list_scheduled_tasks",
    "delete_scheduled_task",
    "t3_pending_request",
    "html_render_all",
    "devices",
  ]

  test("are every T3 tool, in either spelling of the server, outside the visual families", () => {
    for (const server of ["mcp__t3-code__", "mcp__t3_code__"]) {
      for (const name of KEPT) expect(isDeactivatedT3Tool(`${server}${name}`)).toBe(false)
      for (const name of DROPPED) expect(isDeactivatedT3Tool(`${server}${name}`)).toBe(true)
    }
  })

  test("leave every tool of another server or of Pi alone", () => {
    for (const name of ["read", "bash", "codemode", "mcp__other__delegate_task", "delegate_task"])
      expect(isDeactivatedT3Tool(name)).toBe(false)
  })
})

describe("toolArgs with the screen capability", () => {
  const SCREEN = [...BROWSE_TOOLS, ...T3_PREVIEW_TOOLS]

  test("a screen assignment adds browse and T3 preview for any role but no desktop grant", () => {
    for (const role of RoleTask.literals) {
      const plain = toolArgs(DEFAULT_CONFIG, role).tools
      const screen = toolArgs(DEFAULT_CONFIG, role, undefined, { screen: true }).tools
      const added = screen.filter((tool) => !plain.includes(tool))
      // The visual roles already have their own desktop grant and T3 tools.
      const visual = routeFor(role).capabilities.includes("VisualInspection")
      expect(added.toSorted(), role).toEqual((visual ? BROWSE_TOOLS : SCREEN).toSorted())
      for (const tool of SCREEN) expect(screen, role).toContain(tool)
      expect(
        screen.some((tool) => COMPUTER_USE_TOOLS.includes(tool)),
        role,
      ).toBe(visual)
      expect(screen.at(-1), role).toBe("codemode")
      // Only the screen tools differ, and the write tools stay as the role decides.
      expect(
        screen.filter((tool) => plain.includes(tool)),
        role,
      ).toEqual([...plain])
    }
  })

  test("a capability that is off, or whose switch is off, adds none of its tools", () => {
    const tools = (features: Partial<Config["pi"]["features"]>) =>
      toolArgs(withFeatures(features), "Worker.implementation", undefined, { screen: true }).tools
    expect(tools({ computerUse: false })).not.toContain("computer_use_*")
    expect(tools({ browserUse: false })).not.toContain("mcp__browse__*")
    expect(tools({ mcp: false }).some((tool) => tool.startsWith("mcp__t3"))).toBe(false)
    // The MCP servers run in Pi's MCP extension, so their tools need it on.
    expect(tools({ mcp: false }).some((tool) => tool.startsWith("mcp__"))).toBe(false)
    expect(tools({ mcp: false }).some((tool) => COMPUTER_USE_TOOLS.includes(tool))).toBe(false)
    expect(tools({ mcp: true })).toContain("mcp__browse__*")
  })

  test("the headless form grants browser-use's exec and screenshot tools, never its login, and no computer-use or browse tool, whatever the role", () => {
    for (const role of RoleTask.literals) {
      const screen = toolArgs(DEFAULT_CONFIG, role, undefined, {
        screen: true,
        form: "headless",
      }).tools
      for (const tool of [...BROWSER_USE_TOOLS, ...T3_PREVIEW_TOOLS])
        expect(screen, role).toContain(tool)
      expect(screen, role).not.toContain("mcp__browser_use__browser_login")
      expect(screen, role).not.toContain("mcp__browser_use__*")
      expect(
        screen.some((tool) => BROWSE_TOOLS.includes(tool)),
        role,
      ).toBe(false)
      // Not even a visual role, whose own tools they are in the normal form: a headless machine has
      // no desktop.
      expect(
        screen.some((tool) => COMPUTER_USE_TOOLS.includes(tool)),
        role,
      ).toBe(false)
    }
  })

  test("without the capability the form changes nothing but a visual role's computer-use tools", () => {
    for (const role of RoleTask.literals) {
      const normal = toolArgs(DEFAULT_CONFIG, role).tools
      const headless = toolArgs(DEFAULT_CONFIG, role, undefined, { form: "headless" }).tools
      expect(headless, role).toEqual(normal.filter((tool) => !COMPUTER_USE_TOOLS.includes(tool)))
    }
  })

  test("the root takes no screen tools: it excludes them whether or not the option is passed", () => {
    expect(toolArgs(DEFAULT_CONFIG, "root", undefined, { screen: true })).toEqual(
      toolArgs(DEFAULT_CONFIG, "root"),
    )
    const { excludeTools } = toolArgs(DEFAULT_CONFIG, "root")
    for (const tool of [CUA_DRIVER_NAMESPACE, ...BROWSE_TOOLS]) expect(excludeTools).toContain(tool)
  })
})
