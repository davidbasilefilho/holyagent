import { afterEach, beforeEach, expect, test } from "bun:test"
import { spawnSync } from "node:child_process"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import {
  type AssistantMessage,
  createAssistantMessageEventStream,
  type Model,
} from "@earendil-works/pi-ai"
import {
  createAgentSession,
  DefaultResourceLoader,
  type ExtensionAPI,
  type ExtensionToolContext,
  ModelRuntime,
  SessionManager,
  SettingsManager,
  type ToolDefinition,
  type ToolInfo,
} from "@earendil-works/pi-coding-agent"
import { Effect } from "effect"
import { Type } from "typebox"

import piPins from "../../../core/src/config/pi-packages.json" with { type: "json" }
import { piPackageSource } from "../../../runtime/src/config/pi-packages.ts"
import { refuseNonSpecialist, refuseNonSpecialistWorkflow } from "../src/extension.ts"
import { aliasFallbackNote, registerToolAliases } from "../src/tool-aliases.ts"

let fixtureRoot: string
beforeEach(async () => {
  fixtureRoot = await mkdtemp(join(tmpdir(), "holyagent-events-test-"))
  if (spawnSync("git", ["-C", fixtureRoot, "rev-parse", "--show-toplevel"]).status === 0)
    throw new Error("fixture is inside a Git worktree")
})
afterEach(() => rm(fixtureRoot, { recursive: true, force: true }))

const sourceInfo = {
  path: "<fixture>",
  source: piPackageSource("@tintinweb/pi-subagents"),
  scope: "temporary" as const,
  origin: "package" as const,
}
const info = (name: string, exposure: ToolInfo["exposure"] = "direct"): ToolInfo => ({
  name,
  description: "original",
  parameters: Type.Object({ message: Type.String() }),
  exposure,
  sourceInfo:
    name === "fff-multi-grep"
      ? { ...sourceInfo, source: piPackageSource("@ff-labs/pi-fff") }
      : sourceInfo,
})

/** The first release of the line a package's range admits, as `pi-packages.json` records it. */
const floorOf = (name: keyof typeof piPins): string => piPins[name].slice(1)

/** The first release of the line after the one a package's range admits. */
const nextLineOf = (name: keyof typeof piPins): string => {
  const [major = 0, minor = 0, patch = 0] = floorOf(name).split(".").map(Number)
  return major > 0 ? `${major + 1}.0.0` : minor > 0 ? `0.${minor + 1}.0` : `0.0.${patch + 1}`
}
const host = (initial: ToolInfo[], active: string[], allowed: () => boolean = () => true) => {
  const tools = [...initial]
  const definitions: ToolDefinition[] = []
  const pi = {
    getAllTools: () => tools,
    getActiveTools: () => active,
    registerTool: (tool: ToolDefinition) => {
      definitions.push(tool)
      tools.push({ ...tool, exposure: tool.exposure ?? "direct", sourceInfo })
    },
  } as unknown as ExtensionAPI
  registerToolAliases(pi, allowed)
  return { definitions, tools, active }
}

test("a host that reports no tool exposure leaves original names untouched", () => {
  const registered: string[] = []
  const hostWith = (getAllTools: () => unknown) =>
    ({
      getAllTools,
      getActiveTools: () => ["Agent"],
      registerTool: (tool: ToolDefinition) => registered.push(tool.name),
    }) as unknown as ExtensionAPI
  const { exposure: _exposure, ...withoutExposure } = info("Agent")
  for (const getAllTools of [
    () => [withoutExposure],
    () => {
      throw new Error("tools are not available yet")
    },
  ])
    expect(
      registerToolAliases(
        hostWith(getAllTools),
        () => true,
        () => true,
      ),
    ).toEqual([])
  expect(registered).toEqual([])
})

test("alias forwards the original schema, signal, updates and error status through executeTool", async () => {
  const target = info("Agent")
  const { definitions } = host([target], ["Agent"])
  const alias = definitions[0]
  expect(alias?.name).toBe("agent")
  expect(alias?.parameters).toEqual(target.parameters)
  const signal = new AbortController().signal
  const partial = () => {}
  let observed: unknown
  const context = {
    executeTool: (name: string, args: unknown, options: unknown) => {
      observed = { name, args, options }
      return Promise.resolve({
        result: { content: [{ type: "text", text: "denied" }], details: { origin: "target" } },
        isError: true,
      })
    },
  } as unknown as ExtensionToolContext
  const result = await alias!.execute("1", { message: "x" }, signal, partial, context)
  expect(observed).toEqual({
    name: "Agent",
    args: { message: "x" },
    options: { signal, onUpdate: partial },
  })
  expect(result).toMatchObject({ isError: true, details: { origin: "target" } })
})

test("collision, model-only, inactive direct and a disappearing target fail closed", async () => {
  expect(host([info("Agent"), info("agent")], ["Agent"]).definitions).toHaveLength(0)
  expect(host([info("Agent", "model-only")], ["Agent"]).definitions).toHaveLength(0)
  expect(host([info("Agent")], []).definitions).toHaveLength(0)
  expect(
    host(
      [
        {
          ...info("Agent"),
          sourceInfo: { ...sourceInfo, source: "npm:@tintinweb/pi-subagents@0.24.0" },
        },
      ],
      ["Agent"],
    ).definitions,
  ).toHaveLength(0)
  const source = host([info("fff-multi-grep", "deferred")], [])
  const alias = source.definitions[0]
  expect(alias?.name).toBe("fff_multi_grep")
  source.tools[0] = {
    ...info("fff-multi-grep", "deferred"),
    sourceInfo: { ...info("fff-multi-grep").sourceInfo, path: "<replacement>" },
  }
  const changed = await alias!.execute("1", {}, undefined, undefined, {} as ExtensionToolContext)
  expect(changed.isError).toBe(true)
  source.tools.shift()
  const result = await alias!.execute("1", {}, undefined, undefined, {} as ExtensionToolContext)
  expect(result.isError).toBe(true)
})

test("an alias is registered for the package at any release inside its range, and for nothing outside it", () => {
  const name = "@tintinweb/pi-subagents"
  const from = (source: string) => ({ ...info("Agent"), sourceInfo: { ...sourceInfo, source } })
  const aliased = (source: string) => host([from(source)], ["Agent"]).definitions.length
  // The range as setup writes it, in its caret spelling, and exact releases inside it.
  for (const source of [
    piPackageSource(name),
    `npm:${name}@${piPins[name]}`,
    `npm:${name}@${floorOf(name)}`,
  ])
    expect(aliased(source)).toBe(1)
  // The next line, an unversioned source, another package and another kind of source.
  for (const source of [
    `npm:${name}@${nextLineOf(name)}`,
    `npm:${name}`,
    `npm:${name}@latest`,
    `npm:@ff-labs/pi-fff@${floorOf("@ff-labs/pi-fff")}`,
    `git:github.com/tintinweb/pi-subagents@${floorOf(name)}`,
  ])
    expect(aliased(source)).toBe(0)
})

test("an alias refuses a new schema even at the same pinned target and path", async () => {
  const original = info("Agent")
  const { definitions, tools } = host([original], ["Agent"])
  tools[0] = { ...original, parameters: Type.Object({ message: Type.Number() }) }
  const result = await definitions[0]!.execute(
    "1",
    { message: "x" },
    undefined,
    undefined,
    {} as ExtensionToolContext,
  )
  expect(result.isError).toBe(true)
  expect(JSON.stringify(result.content)).toContain("no longer callable with its registered schema")
})

test("the fallback note names the original of each alias the session lacks that the text names", () => {
  const text = "call `agent`, `subagent_workflow` and `fff_multi_grep`"
  expect(aliasFallbackNote(["read", "Agent", "SubagentWorkflow", "fff-multi-grep"], text)).toBe(
    "Tool names in this session: call `Agent` where HolyAgent's text says `agent`, `SubagentWorkflow` where HolyAgent's text says `subagent_workflow`, `fff-multi-grep` where HolyAgent's text says `fff_multi_grep`.",
  )
  expect(aliasFallbackNote(["Agent", "agent", "SubagentWorkflow"], text)).toBe(
    "Tool names in this session: call `SubagentWorkflow` where HolyAgent's text says `subagent_workflow`.",
  )
  // A name the text does not use needs no note; no original listed means nothing to call.
  expect(aliasFallbackNote(["Agent", "SubagentWorkflow"], "call `fff_multi_grep`")).toBeUndefined()
  expect(aliasFallbackNote(["read", "bash"], text)).toBeUndefined()
  expect(
    aliasFallbackNote(
      ["Agent", "agent", "SubagentWorkflow", "subagent_workflow", "fff_multi_grep"],
      text,
    ),
  ).toBeUndefined()
})

test("canonical gates apply to aliases and originals", async () => {
  for (const toolName of ["Agent", "agent"])
    expect(refuseNonSpecialist({ toolName, input: { subagent_type: "untrusted" } })?.block).toBe(
      true,
    )
  for (const toolName of ["SubagentWorkflow", "subagent_workflow"])
    expect(
      (
        await Effect.runPromise(
          refuseNonSpecialistWorkflow({
            toolName,
            input: { script: "await agent('x', { agentType: dynamic })" },
          }),
        )
      )?.block,
    ).toBe(true)
})

test("Pi SDK runs the alias and nested original through independent tool hooks", async () => {
  for (const deny of ["none", "target", "alias", "schema", "throw", "disabled"] as const) {
    const hooks: string[] = []
    let calls = 0
    let enabled = true
    let nestedSignal: AbortSignal | undefined
    const updates: string[] = []
    const settingsManager = SettingsManager.inMemory()
    const loader = new DefaultResourceLoader({
      cwd: fixtureRoot,
      agentDir: join(fixtureRoot, "agent"),
      settingsManager,
      noSkills: true,
      noPromptTemplates: true,
      noThemes: true,
      noContextFiles: true,
      extensionFactories: [
        (pi) => {
          pi.registerTool({
            name: "Agent",
            label: "Agent",
            description: "fixture",
            parameters: Type.Object({ message: Type.String() }),
            execute: (_id, _params, signal, onUpdate) => {
              calls++
              nestedSignal = signal
              if (deny === "throw") return Promise.reject(new Error("target failed"))
              onUpdate?.({ content: [{ type: "text", text: "partial" }], details: {} })
              return Promise.resolve({
                content: [{ type: "text" as const, text: "original result" }],
                details: { ok: true },
              })
            },
          })
          pi.on("tool_call", (event) => {
            hooks.push(event.toolName)
            return (deny === "target" && event.toolName === "Agent") ||
              (deny === "alias" && event.toolName === "agent")
              ? { block: true, reason: `${deny} denied` }
              : undefined
          })
          pi.on("session_start", () => {
            registerToolAliases(
              pi,
              () => enabled,
              () => true,
            )
          })
        },
      ],
    })
    await loader.reload()
    const runtime = await ModelRuntime.create({
      authPath: join(fixtureRoot, "agent", "auth.json"),
      modelsPath: join(fixtureRoot, "agent", "models.json"),
    })
    runtime.registerProvider("mock-alias", {
      api: "openai-completions",
      baseUrl: "https://example.invalid",
      apiKey: "fixture",
      models: [
        {
          id: "mock",
          name: "mock",
          reasoning: false,
          input: ["text"],
          cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
          contextWindow: 10000,
          maxTokens: 1000,
        },
      ],
    })
    const model: Model<"openai-completions"> = {
      id: "mock",
      name: "mock",
      api: "openai-completions",
      provider: "mock-alias",
      baseUrl: "https://example.invalid",
      reasoning: false,
      input: ["text"],
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
      contextWindow: 10000,
      maxTokens: 1000,
    }
    const { session } = await createAgentSession({
      cwd: fixtureRoot,
      agentDir: join(fixtureRoot, "agent"),
      modelRuntime: runtime,
      model,
      resourceLoader: loader,
      sessionManager: SessionManager.inMemory(),
      settingsManager,
    })
    await session.bindExtensions({})
    if (deny === "disabled") enabled = false
    expect(session.getAllTools().map((tool) => tool.name)).toContain("Agent")
    expect(session.getCallableToolNames()).toContain("Agent")
    expect(session.getActiveToolNames()).toContain("agent")
    const unsubscribe = session.subscribe((event) => {
      if (event.type === "tool_execution_update") updates.push(JSON.stringify(event.partialResult))
    })
    let count = 0
    const declared: string[][] = []
    session.agent.streamFunction = (_model, context) => {
      const names = new Set<string>()
      for (const message of context.messages) {
        if (message.role !== "system") continue
        for (const tool of message.toolsRemoved ?? []) names.delete(tool.name)
        for (const tool of message.toolsAdded ?? []) names.add(tool.name)
      }
      declared.push([...names])
      const stream = createAssistantMessageEventStream()
      const first = count++ === 0
      const message: AssistantMessage = {
        role: "assistant",
        content: first
          ? [
              {
                type: "toolCall",
                id: "call-1",
                name: "agent",
                arguments:
                  deny === "schema" ? { message: { invalid: true } } : { message: "hello" },
              },
            ]
          : [{ type: "text", text: "done" }],
        api: model.api,
        provider: model.provider,
        model: model.id,
        stopReason: first ? "toolUse" : "stop",
        timestamp: Date.now(),
        usage: {
          input: 0,
          output: 0,
          cacheRead: 0,
          cacheWrite: 0,
          totalTokens: 0,
          cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
        },
      }
      queueMicrotask(() =>
        stream.push({ type: "done", reason: first ? "toolUse" : "stop", message }),
      )
      return stream
    }
    await session.prompt("start")
    expect(declared.length).toBeGreaterThan(0)
    for (const names of declared) {
      expect(names.filter((name) => name === "agent" || name === "Agent")).toEqual(["agent"])
    }
    expect(hooks).toEqual(
      deny === "schema"
        ? []
        : deny === "alias" || deny === "disabled"
          ? ["agent"]
          : ["agent", "Agent"],
    )
    expect(calls).toBe(deny === "none" || deny === "throw" ? 1 : 0)
    if (deny === "none") {
      expect(nestedSignal).toBeInstanceOf(AbortSignal)
      expect(updates.some((update) => update.includes("partial"))).toBe(true)
    }
    const result = session.messages.find((message) => message.role === "toolResult")
    expect(result).toMatchObject({ isError: deny !== "none" })
    if (deny !== "schema")
      expect(JSON.stringify(result)).toContain(
        deny === "none"
          ? "original result"
          : deny === "throw"
            ? "target failed"
            : deny === "disabled"
              ? "disabled or unavailable"
              : `${deny} denied`,
      )
    unsubscribe()
    session.dispose()
  }
})
