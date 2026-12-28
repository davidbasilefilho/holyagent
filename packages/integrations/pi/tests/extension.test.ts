import { describe, expect, test } from "bun:test"
import { spawnSync } from "node:child_process"
import { readFileSync, realpathSync } from "node:fs"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, posix, resolve, win32 } from "node:path"

import { createEventBus, type ToolDefinition } from "@earendil-works/pi-coding-agent"
import type {
  ExecResult,
  ExtensionAPI,
  ExtensionContext,
  ToolRendererResolver,
  ToolRenderers,
} from "@earendil-works/pi-coding-agent"
import { assignment, intent, makeContext } from "@holyagent/core"
import { piPackageSource, piPackageSpecifier } from "@holyagent/core/config/pi-packages.ts"
import { Config, defaultConfig } from "@holyagent/core/config/schema.ts"
import { toPosix } from "@holyagent/core/domain/paths.ts"
import { providerEnv, routedModels } from "@holyagent/core/pi/provider.ts"
import { toolArgs } from "@holyagent/core/pi/tools.ts"
import { Effect, Schema } from "effect"

import { HOST_VARIABLE, WORKFLOWS_VARIABLE } from "../../../runtime/src/cli/config.ts"
import { CONTEXT_BUDGET, SESSION_REMINDER } from "../../../runtime/src/cli/sessioncontext.ts"
import { BUNDLED_VERSION } from "../../../runtime/src/cli/version.ts"
import {
  parseOutput,
  PI_ROOT_PLACEHOLDER,
  PI_SESSION_REMINDER,
  piRootCore,
} from "../../../runtime/src/hooks/pi-context.ts"
import { PI_T3_RULES } from "../../../runtime/src/instructions/t3-code.ts"
import { PI_ROOT_PROMPT, PI_ROOT_PROMPTS } from "../../../runtime/src/pi/root-prompt.ts"
import {
  AGENT_TOOL,
  type BunSearch,
  CACHE_RETENTION_ENV,
  childAgent,
  CMD_NOT_FOUND,
  CONTEXT_MESSAGE,
  type CoreServices,
  createExtension as actualCreateExtension,
  CUT_OFF_REPORT,
  EMPTY_REPORT,
  type ExtensionOptions,
  failedFinalMessage,
  fillPackageRoot,
  findBun,
  HOST_ENV,
  nodeExecutable,
  NOTICE_MESSAGE,
  refuseNonSpecialist,
  refuseNonSpecialistWorkflow,
  ROLE_FLAG,
  runtimeArgs,
  WORKFLOW_TOOL,
  workflowCallLine,
  workflowRenderers,
  WORKFLOWS_ENV,
} from "../src/extension.ts"
import { familyAgentPrompt, promptBody } from "../src/families.ts"
import { DIST_DIRECTORY, REPOSITORY } from "../src/files.ts"
import { AGENT_TYPES, SCREEN_SPECIALIST_NAMES, SPECIALIST_NAMES } from "../src/specialists.ts"
import { removeTemporary } from "./temp-folder.ts"

// The extension reads its core in-process; these tests give it a stand-in core whose answers come
// from the fake Pi's responder, as the command `holyagent` with the core operation as arguments.
// The real core is tested in native-direct.test.ts and at the end of this file.
const CORE = "holyagent"
const createExtension =
  (options: ExtensionOptions = {}) =>
  (pi: ExtensionAPI) => {
    const core = (signal: AbortSignal, ...words: ReadonlyArray<string>) => {
      const failed = (reason: string) =>
        new Error(`\`holyagent ${words.join(" ")}\` failed: ${reason}`)
      return Effect.tryPromise({
        try: (stop) => pi.exec(CORE, [...words], { signal: AbortSignal.any([signal, stop]) }),
        catch: (cause) => failed(String(cause)),
      }).pipe(
        Effect.flatMap((result) =>
          result.code === 0 && !result.killed
            ? Effect.succeed(result.stdout)
            : Effect.fail(failed(result.stderr.trim().replace(/^error: /, ""))),
        ),
      )
    }
    const coreServices: CoreServices = {
      config: (_project, folders, signal) =>
        core(signal, "config", ...folders).pipe(
          Effect.flatMap((text) =>
            Schema.decodeUnknownEffect(Schema.fromJsonString(Config), {
              onExcessProperty: "error",
            })(text),
          ),
        ),
      directory: (_project, top, git, signal) =>
        git
          ? core(signal, "state", "mode").pipe(
              Effect.flatMap((text) => parseOutput("state mode", text)),
              Effect.map((value) => value["directory"]),
            )
          : Effect.succeed(join(top, ".holyagent")),
      status: (_project, signal) =>
        core(signal, "status").pipe(Effect.flatMap((text) => parseOutput("status", text))),
      reconcile: (_project, signal) =>
        core(signal, "reconcile").pipe(Effect.flatMap((text) => parseOutput("reconcile", text))),
    }
    return actualCreateExtension({ ...options, coreServices })(pi)
  }

const PACKAGE_ROOT = join(REPOSITORY, DIST_DIRECTORY)
// What the extension starts Bun with: the bundled CLI, never the `sh` wrapper.
const RUNTIME = runtimeArgs(PACKAGE_ROOT)
// The install root a session role's context names. The core carries it twice, so a fixed one keeps
// how much of the context budget the core takes, and so whether the status rows fit, independent of
// where the checkout lives.
const INSTALL_ROOT = resolve("/opt/holyagent-pi")
// A machine with Bun on its PATH, and a Windows one: the program the extension starts is the
// full path it found, never a bare `bun`. The extension joins what it finds with the test
// process's own path module (a `\` on Windows), so the stub's path is joined the same way.
const BUN = join("/stub/bin", "bun")
const BUN_SEARCH: BunSearch = {
  env: { PATH: "/stub/bin" },
  exists: (path) => path === BUN,
  executable: () => true,
}
const WINDOWS_BUN = "C:\\stub\\bin\\bun.exe"
const WINDOWS_SEARCH: BunSearch = {
  env: { Path: "C:\\stub\\bin" },
  exists: (path) => path === WINDOWS_BUN,
}
const DEFAULTS = await Effect.runPromise(defaultConfig)
const CONFIG = JSON.stringify(DEFAULTS)
const DISABLED = JSON.stringify({
  ...(await Effect.runPromise(defaultConfig)),
  pi: { ...(await Effect.runPromise(defaultConfig)).pi, enable: false },
})

/** What `pi --list-models` prints for a catalog that lists every model of the default routes. */
const CATALOG = [
  "provider     model   context  max-out  thinking  images",
  ...routedModels(DEFAULTS).map(
    ({ provider, model }) => `${provider}  ${model}  256K  32K  yes  no`,
  ),
].join("\n")

/** The answers of the `pi` probes of a provider that is logged in and lists every route's model. */
const readyPi: PiProbe = (args) =>
  args[0] === "auth" ? { code: 0 } : { code: 0, stdout: `${CATALOG}\n` }

type PiProbe = (args: ReadonlyArray<string>, signal?: AbortSignal) => Outcome | Promise<Outcome>

interface Call {
  readonly command: string
  readonly args: ReadonlyArray<string>
  readonly cwd: string | undefined
  readonly signal: AbortSignal | undefined
}

type Outcome = Partial<Pick<ExecResult, "stdout" | "stderr" | "code" | "killed">>
type Responder = (call: Call, runtime: ReadonlyArray<string>) => Outcome | Promise<Outcome>

/** The core operation a call stands for, or undefined for a program the extension starts. */
const subcommand = (call: Call): ReadonlyArray<string> | undefined =>
  call.command === CORE ? call.args : undefined

/** The arguments of a `pi` probe: a plain call, or the one `cmd.exe` makes on Windows. */
const probeArgs = (call: Call): ReadonlyArray<string> | undefined =>
  call.command === "pi"
    ? call.args
    : call.command === "cmd.exe" && call.args.slice(0, 5).join(" ") === "/d /s /c call pi"
      ? call.args.slice(5)
      : undefined

const STATUS =
  "intents[1]{id,revision,objective,running,unaccepted}:\n  intent-a,1,Ship the thing,0,0\n"
const RECONCILE =
  "running[1]{id,role,agent,startedAt}:\n  assignment-1,Worker.implementation,agent-1,null\n"

/** A project with state: the exit-0 answers a healthy install gives, overridden per command. */
const healthy =
  (directory: string, overrides: Readonly<Record<string, Outcome>> = {}): Responder =>
  (call, runtime) => {
    const given = overrides[runtime[0] === "state" ? "state mode" : (runtime[0] ?? call.command)]
    if (given !== undefined) return given
    if (call.command === "git") return { stdout: "/work/project\n" }
    switch (runtime[0]) {
      case "config":
        return { stdout: `${CONFIG}\n` }
      case "status":
        return { stdout: STATUS }
      case "reconcile":
        return { stdout: RECONCILE }
      case "state":
        return { stdout: `mode: work\nconfigured: true\ndirectory: ${directory}\n` }
      default:
        return { code: 2, stderr: "error: Usage: unexpected\n" }
    }
  }

const SESSION_CWD = "/work/project/src"

/** A fake ExtensionAPI that records what the extension registers and runs. */
const fakeApi = (
  responder: Responder,
  value?: string | boolean,
  cwd = SESSION_CWD,
  session: {
    readonly name?: string
    readonly activeTools?: ReadonlyArray<string>
    /** Every registered tool; the active ones by default. */
    readonly allTools?: ReadonlyArray<string>
    readonly toolInfo?: ReadonlyArray<object>
    /**
     * What the `pi` probes (`pi auth check`, `pi --list-models`) answer; a ready provider by
     * default.
     */
    readonly pi?: PiProbe
    /** Makes `setActiveTools` throw this. */
    readonly toolsFail?: Error
    /** Makes the first `setActiveTools` throw this; later calls succeed. */
    readonly toolsFailOnce?: Error
    /**
     * The context's run mode, read by the native root grant and by a session under T3 Code; absent
     * for a session Pi bound with no mode, such as a child of the subagent package.
     */
    readonly mode?: ExtensionContext["mode"]
    /** The context's `ui`, likewise only for a session that uses it. */
    readonly ui?: object
    /** The context's active model; none by default. */
    readonly model?: { readonly provider: string; readonly id?: string }
    /** Other members of the context a test gives (a session manager, a model registry). */
    readonly members?: Readonly<Record<string, unknown>>
    /** Makes `registerMcpServer` throw this. */
    readonly mcpFail?: Error
    readonly events?: ReturnType<typeof createEventBus>
    readonly flagValues?: Readonly<Record<string, string | boolean>>
  } = {},
) => {
  const flags = new Map<string, { type: string; default?: string }>()
  const handlers = new Map<string, Array<(...args: Array<never>) => unknown>>()
  const calls: Array<Call> = []
  const sent: Array<unknown> = []
  // The tool lists the extension passed to setActiveTools, in order.
  const toolSets: Array<ReadonlyArray<string>> = []
  // The test's own list when it gives one, so a change it makes mid-session reaches the extension.
  const active = (session.activeTools ?? []) as Array<string>
  const touched: Array<string> = []
  let failedOnce = false
  const renderers: Array<ToolRendererResolver> = []
  // The tools the extension registered (only `apply_patch`, inactive).
  const tools: Array<{ readonly name: string }> = []
  // The MCP servers the extension registered, by name, with the config it gave.
  const mcpServers: Array<{ readonly name: string; readonly config: unknown }> = []
  // The commands started and not yet settled: a process that is still running.
  const running = { count: 0 }
  const api = {
    registerFlag: (name: string, options: { type: string; default?: string }) =>
      void flags.set(name, options),
    getFlag: (name: string) => session.flagValues?.[name] ?? value ?? flags.get(name)?.default,
    events: session.events,
    registerToolRenderer: (resolver: ToolRendererResolver) => void renderers.push(resolver),
    registerTool: (tool: { readonly name: string }) => void tools.push(tool),
    registerCommand: () => undefined,
    registerMcpServer: (name: string, config: unknown) => {
      if (session.mcpFail !== undefined) throw session.mcpFail
      mcpServers.push({ name, config })
    },
    getSessionName: () => session.name,
    getActiveTools: () => [...active],
    getAllTools: () => session.toolInfo ?? (session.allTools ?? active).map((name) => ({ name })),
    setActiveTools: (names: ReadonlyArray<string>) => {
      if (session.toolsFail !== undefined) throw session.toolsFail
      if (session.toolsFailOnce !== undefined && !failedOnce) {
        failedOnce = true
        throw session.toolsFailOnce
      }
      toolSets.push(names)
      active.splice(0, active.length, ...names)
    },
    on: (event: string, handler: (...args: Array<never>) => unknown) => {
      handlers.set(event, [...(handlers.get(event) ?? []), handler])
      return () => undefined
    },
    sendMessage: (message: unknown) => void sent.push(message),
    exec: async (
      command: string,
      args: Array<string>,
      options?: { cwd?: string; signal?: AbortSignal; timeout?: number },
    ): Promise<ExecResult> => {
      const call: Call = { command, args, cwd: options?.cwd, signal: options?.signal }
      calls.push(call)
      running.count += 1
      try {
        const probe = probeArgs(call)
        const outcome =
          probe !== undefined
            ? await (session.pi ?? readyPi)(probe, options?.signal)
            : await responder(call, subcommand(call) ?? [])
        return { stdout: "", stderr: "", code: 0, killed: false, truncated: false, ...outcome }
      } finally {
        running.count -= 1
      }
    },
  }
  // Only `cwd` and `mode` of the context are read, and `ui` when the test gives it: any other
  // member fails the test.
  const context = new Proxy(
    { cwd },
    {
      get: (target, key) => {
        if (key === "cwd") return target.cwd
        if (key === "mode") return session.mode
        if (key === "ui" && session.ui !== undefined) return session.ui
        // The auto-review gate reads the active model's provider on every tool call; the model is
        // absent unless a test gives one, which keeps the gate inert.
        if (key === "model") return session.model
        // The launch record reads the session's level for a launch that passed none.
        if (key === "thinkingLevel") return undefined
        if (typeof key === "string" && session.members !== undefined && key in session.members)
          return session.members[key]
        // The time of the last reply is read before each run; these sessions have none.
        if (key === "sessionManager") return { getBranch: () => [] }
        touched.push(String(key))
        throw new Error(`the extension used ctx.${String(key)}`)
      },
    },
  ) as unknown as ExtensionContext
  const emit = async (event: string, payload: object = {}): Promise<Array<unknown>> => {
    const results: Array<unknown> = []
    for (const handler of handlers.get(event) ?? [])
      results.push(await (handler as (e: object, c: ExtensionContext) => unknown)(payload, context))
    return results
  }
  return {
    pi: api as unknown as ExtensionAPI,
    flags,
    handlers,
    renderers,
    tools,
    mcpServers,
    calls,
    sent,
    toolSets,
    touched,
    running,
    emit,
  }
}

interface Delivered {
  readonly message?: { customType: string; content: string; display: boolean }
  readonly systemPrompt?: string
}

/** A home with nothing in it, so that the settings of whoever runs the tests decide nothing. */
const NO_HOME = join(tmpdir(), "holyagent-no-home")

/** Starts the extension on a fake API, runs `start`, and returns what the next run is told. */
const run = async (
  responder: Responder,
  options: {
    flag?: string | boolean
    start?: object
    cwd?: string
    afterwards?: (api: ReturnType<typeof fakeApi>) => Promise<void>
    /** The session's name: a child of the package has `<agent>#<id>`. */
    sessionName?: string
    activeTools?: ReadonlyArray<string>
    allTools?: ReadonlyArray<string>
    toolInfo?: ReadonlyArray<object>
    pi?: PiProbe
    toolsFail?: Error
    toolsFailOnce?: Error
    mode?: ExtensionContext["mode"]
    ui?: object
    model?: { readonly provider: string; readonly id?: string }
    members?: Readonly<Record<string, unknown>>
    mcpFail?: Error
    /** The values of other flags, by name; the role flag stays `flag`. */
    flagValues?: Readonly<Record<string, string | boolean>>
    deadlineMs?: number
    /** Starts the session and stops there, so no run takes what the start produced. */
    startOnly?: boolean
    /** The environment the extension writes to; one that holds an empty home by default. */
    env?: Record<string, string | undefined>
    systemPrompt?: string
    packageRoot?: string
    platformPath?: ExtensionOptions["platformPath"]
    platform?: ExtensionOptions["platform"]
    /** Where Bun is: on the PATH of a POSIX machine, or of a Windows one with `platform` win32. */
    bunSearch?: BunSearch
    /** The Node the extension falls back on; none by default, as under Bun. */
    node?: string
  } = {},
) => {
  const api = fakeApi(responder, options.flag, options.cwd, {
    ...(options.sessionName === undefined ? {} : { name: options.sessionName }),
    ...(options.activeTools === undefined ? {} : { activeTools: options.activeTools }),
    ...(options.allTools === undefined ? {} : { allTools: options.allTools }),
    ...(options.toolInfo === undefined ? {} : { toolInfo: options.toolInfo }),
    ...(options.pi === undefined ? {} : { pi: options.pi }),
    ...(options.toolsFail === undefined ? {} : { toolsFail: options.toolsFail }),
    ...(options.toolsFailOnce === undefined ? {} : { toolsFailOnce: options.toolsFailOnce }),
    ...(options.mode === undefined ? {} : { mode: options.mode }),
    ...(options.ui === undefined ? {} : { ui: options.ui }),
    ...(options.model === undefined ? {} : { model: options.model }),
    ...(options.members === undefined ? {} : { members: options.members }),
    ...(options.mcpFail === undefined ? {} : { mcpFail: options.mcpFail }),
    ...(options.flagValues === undefined ? {} : { flagValues: options.flagValues }),
  })
  const env = options.env ?? { HOME: NO_HOME }
  createExtension({
    packageRoot: options.packageRoot ?? PACKAGE_ROOT,
    env,
    ...(options.deadlineMs === undefined ? {} : { deadlineMs: options.deadlineMs }),
    ...(options.platformPath === undefined ? {} : { platformPath: options.platformPath }),
    // A POSIX machine unless a test says otherwise, whatever the platform the tests run on.
    platform: options.platform ?? "linux",
    bunSearch: options.bunSearch ?? (options.platform === "win32" ? WINDOWS_SEARCH : BUN_SEARCH),
    ...(options.node === undefined ? {} : { node: options.node }),
  })(api.pi)
  await api.emit("session_start", options.start ?? { reason: "startup" })
  await options.afterwards?.(api)
  if (options.startOnly === true) return { api, delivered: undefined, env }
  const results = await api.emit("before_agent_start", {
    prompt: "hello",
    systemPrompt: options.systemPrompt ?? "the system prompt",
  })
  const delivered = results.find((result) => result !== undefined) as Delivered | undefined
  return { api, delivered, env, results }
}

const startedWith = (calls: ReadonlyArray<Call>) =>
  calls.map((call) => subcommand(call)?.join(" ")).filter((entry) => entry !== undefined)

describe("the role flag", () => {
  const projects = async () => {
    const directory = await mkdtemp(join(tmpdir(), "holyagent-pi-role-"))
    return { directory, done: () => removeTemporary(directory) }
  }

  test("root and specialist get the status without the core; session adds the core", async () => {
    const { directory, done } = await projects()
    const core = piRootCore(toPosix(INSTALL_ROOT))
    const text = async (flag: string) =>
      (await run(healthy(directory), { flag, packageRoot: INSTALL_ROOT })).delivered?.message
        ?.content ?? ""
    const [root, specialist, session] = [
      await text("root"),
      await text("specialist"),
      await text("session"),
    ]
    for (const body of [root, specialist, session]) expect(body).toContain("Ship the thing")
    expect(root).not.toContain(core)
    expect(specialist).not.toContain(core)
    expect(session).toContain(core)
    // The package folder is named once, as the variable the command sets and then uses.
    expect(session).toContain(`PKG='${toPosix(INSTALL_ROOT)}'; bun `)
    expect(session).toContain('"$PKG/scripts/holyagent-cli.js"')
    expect(session).not.toContain(PI_ROOT_PLACEHOLDER)
    // The reminder restates root rules: the root and the session role end with the Pi block, the
    // specialist with none, and nobody gets the Claude block.
    expect(root.endsWith(PI_SESSION_REMINDER)).toBe(true)
    expect(session.endsWith(PI_SESSION_REMINDER)).toBe(true)
    expect(specialist).not.toContain(PI_SESSION_REMINDER)
    for (const body of [root, specialist, session]) expect(body).not.toContain(SESSION_REMINDER)
    await done()
  })

  test("an unknown value fails closed with a message and runs no status call", async () => {
    for (const flag of ["wizard", "", true]) {
      const { api, delivered } = await run(healthy("/missing"), { flag })
      expect(delivered?.message?.customType).toBe(NOTICE_MESSAGE)
      expect(delivered?.message?.display).toBe(true)
      expect(delivered?.message?.content).toContain(`--${ROLE_FLAG}`)
      expect(delivered?.message?.content).toContain("root, specialist, session")
      expect(startedWith(api.calls)).not.toContain("status")
    }
  })
})

describe("what runs and when", () => {
  const withState = async () => {
    const directory = await mkdtemp(join(tmpdir(), "holyagent-pi-state-"))
    return { directory, done: () => removeTemporary(directory) }
  }

  test("the status is a message on the next run, delivered once and never sent; the root prompt comes on every run", async () => {
    const { directory, done } = await withState()
    const { api, delivered } = await run(healthy(directory))
    expect(Object.keys(delivered ?? {}).toSorted()).toEqual(["message", "systemPrompt"])
    expect(delivered?.message?.display).toBe(false)
    expect(api.sent).toEqual([])
    const again = (await api.emit("before_agent_start", {
      prompt: "again",
      systemPrompt: "the system prompt",
    })) as Array<Delivered | undefined>
    expect(again[0]?.systemPrompt).toBe(delivered?.systemPrompt)
    expect(again[0]?.message).toBeUndefined()
    expect(again[1]).toBeUndefined()
    await done()
  })
})

describe("the context", () => {
  test("stays within the budget for every role, however much state there is", async () => {
    const directory = await mkdtemp(join(tmpdir(), "holyagent-pi-budget-"))
    const rows = Array.from(
      { length: 400 },
      (_, at) => `  intent-${at},${at},${"objective ".repeat(60).trim()},3,4`,
    )
    const status = `intents[400]{id,revision,objective,running,unaccepted}:\n${rows.join("\n")}\n`
    const running = Array.from(
      { length: 200 },
      (_, at) => `  assignment-${at},Worker.implementation,agent-${at},null`,
    )
    const reconcile = `running[200]{id,role,agent,startedAt}:\n${running.join("\n")}\n`
    for (const flag of ["root", "specialist", "session"]) {
      const { delivered } = await run(
        healthy(directory, { status: { stdout: status }, reconcile: { stdout: reconcile } }),
        { flag, start: { reason: "resume" }, packageRoot: INSTALL_ROOT },
      )
      expect(delivered?.message?.customType).toBe(CONTEXT_MESSAGE)
      expect(delivered?.message?.content.length).toBeLessThanOrEqual(CONTEXT_BUDGET)
      expect(delivered?.message?.content.length).toBeGreaterThan(1000)
    }
    await removeTemporary(directory)
  })

  test("is empty without a .holyagent folder, except the core of a session role", async () => {
    const missing = join(tmpdir(), "holyagent-pi-no-such-folder", ".holyagent")
    expect((await run(healthy(missing), { flag: "root" })).delivered?.message).toBeUndefined()
    expect((await run(healthy(missing), { flag: "specialist" })).delivered).toBeUndefined()
    const { delivered } = await run(healthy(missing), { flag: "session" })
    expect(delivered?.message?.customType).toBe(CONTEXT_MESSAGE)
    expect(delivered?.message?.content).toContain("You are the root")
    expect(delivered?.message?.content).not.toContain("holyagent status:")
    expect(delivered?.message?.content.length).toBeLessThanOrEqual(CONTEXT_BUDGET)
  })
})

describe("failing closed", () => {
  test("a notice carries no control or format character, and keeps ordinary text", async () => {
    // A control character becomes a space. Escape sequences and bidi overrides, then word joiners, a soft hyphen, the tag
    // block and variation selectors.
    const hidden =
      "\u001b\u009b\u0007\u0000\u200f\u202e\u007f\u2060\u061c\u180e\u00ad\u{e0041}\ufe0f"
    const { delivered } = await run(
      healthy("/missing", {
        status: { code: 4, stderr: `error: ca${hidden}fe \u65e5\u672c\u8a9e \u00fc\n` },
      }),
    )
    expect(delivered?.message?.content).toBe(
      "holyagent: `holyagent status` failed: ca fe \u65e5\u672c\u8a9e \u00fc",
    )
  })

  test("a rejected exec is a notice too, and a later compaction still works", async () => {
    const directory = await mkdtemp(join(tmpdir(), "holyagent-pi-reject-"))
    const healthyAnswer = healthy(directory)
    let broken = true
    const { delivered, api } = await run((call, runtime) => {
      if (broken && runtime[0] === "status") throw new Error("spawn sh ENOENT")
      return healthyAnswer(call, runtime)
    }, {})
    expect(delivered?.message?.customType).toBe(NOTICE_MESSAGE)
    expect(delivered?.message?.content).toContain("spawn sh ENOENT")
    broken = false
    await api.emit("session_compact", { reason: "manual" })
    const again = (await api.emit("before_agent_start", { prompt: "x" })).at(0) as Delivered
    expect(again.message?.customType).toBe(CONTEXT_MESSAGE)
    await removeTemporary(directory)
  })
})

describe("the config", () => {
  test("pi.enable false adds nothing and runs no status call", async () => {
    for (const flag of ["root", "specialist", "session"]) {
      const { api, delivered } = await run(
        healthy("/missing", { config: { stdout: `${DISABLED}\n` } }),
        {
          flag,
        },
      )
      expect(delivered).toBeUndefined()
      expect(startedWith(api.calls)).not.toContain("status")
      expect(startedWith(api.calls)).not.toContain("reconcile")
      expect(api.sent).toEqual([])
    }
  })
})

/**
 * Two promises that hold a command and tell the test where it is: `entered` settles when the
 * command reaches the gate, and `promise` holds it until the test calls `open`. The tests wait for
 * `entered` instead of for time.
 */
const gate = () => {
  let open = () => {}
  let enter = () => {}
  const promise = new Promise<void>((release) => void (open = release))
  const entered = new Promise<void>((reached) => void (enter = reached))
  return { promise, open, entered, enter }
}

/**
 * Answers once the gate opens, or as a stopped command when the signal aborts first. The gate's
 * `entered` settles as the command arrives.
 */
const gated = (
  hold: ReturnType<typeof gate>,
  answer: Outcome,
  signal?: AbortSignal,
): Promise<Outcome> =>
  new Promise((settle) => {
    hold.enter()
    const stop = () => settle({ killed: true, code: 143 })
    if (signal?.aborted) return stop()
    signal?.addEventListener("abort", stop, { once: true })
    void hold.promise.then(() => settle(answer))
  })

describe("order and time", () => {
  const state = async () => {
    const directory = await mkdtemp(join(tmpdir(), "holyagent-pi-order-"))
    return { directory, done: () => removeTemporary(directory) }
  }

  test("a compaction aborts the gather still pending and delivers its own result", async () => {
    const { directory, done } = await state()
    const hold = gate()
    const inner = healthy(directory)
    let first = true
    const api = fakeApi((call, runtime) => {
      if (runtime[0] !== "status" || !first) return inner(call, runtime)
      first = false
      return gated(hold, { stdout: STATUS }, call.signal)
    })
    createExtension({
      packageRoot: PACKAGE_ROOT,
      env: {},
      platform: "linux",
      bunSearch: BUN_SEARCH,
    })(api.pi)
    const started = api.emit("session_start", { reason: "startup" })
    await hold.entered
    const older = api.calls.filter((call) => subcommand(call)?.[0] === "status")[0]?.signal
    expect(older?.aborted).toBe(false)
    await api.emit("session_compact", { reason: "threshold" })
    expect(older?.aborted).toBe(true)
    await started
    const delivered = (await api.emit("before_agent_start", { prompt: "x" })).at(0) as Delivered
    expect(delivered.message?.customType).toBe(CONTEXT_MESSAGE)
    expect(delivered.message?.content).toContain("holyagent reconcile:")
    // The aborted gather asked for nothing more.
    expect(startedWith(api.calls).filter((entry) => entry === "reconcile")).toHaveLength(1)
    await done()
  })

  test("a shutdown drops the result of the gather it stopped", async () => {
    const { directory, done } = await state()
    const hold = gate()
    const inner = healthy(directory)
    const api = fakeApi((call, runtime) =>
      runtime[0] === "status" ? gated(hold, { stdout: STATUS }, call.signal) : inner(call, runtime),
    )
    createExtension({
      packageRoot: PACKAGE_ROOT,
      env: {},
      platform: "linux",
      bunSearch: BUN_SEARCH,
    })(api.pi)
    const started = api.emit("session_start", { reason: "startup" })
    await hold.entered
    await api.emit("session_shutdown", { reason: "quit" })
    await started
    expect(await api.emit("before_agent_start", { prompt: "x" })).toEqual([undefined])
    await done()
  })
})

describe("no command outlives a gather", () => {
  // A stopped command takes a while to exit, as a process does: it settles `delay` ms after the
  // signal aborts, which a gather that does not wait for it would return before.
  const slowToStop =
    (hold: ReturnType<typeof gate>, answer: Outcome, delay = 60) =>
    (call: Call): Promise<Outcome> =>
      new Promise((settle) => {
        hold.enter()
        const stop = () => void setTimeout(() => settle({ killed: true, code: 143 }), delay)
        if (call.signal?.aborted) return stop()
        call.signal?.addEventListener("abort", stop, { once: true })
        void hold.promise.then(() => settle(answer))
      })

  test("at the deadline, the command in flight is stopped and awaited before the notice is delivered", async () => {
    const hold = gate()
    const inner = healthy("/missing")
    const api = fakeApi((call, runtime) =>
      call.command === "git" ? slowToStop(hold, {})(call) : inner(call, runtime),
    )
    createExtension({
      packageRoot: PACKAGE_ROOT,
      env: {},
      platform: "linux",
      bunSearch: BUN_SEARCH,
      deadlineMs: 100,
    })(api.pi)
    await api.emit("session_start", { reason: "startup" })
    expect(api.running.count).toBe(0)
    const delivered = (await api.emit("before_agent_start", { prompt: "x" })).at(0) as Delivered
    expect(delivered.message?.content).toContain("longer than")
  })

  // A command that exits only when the test lets it, after it was stopped: a process that is slow
  // to leave, which a shutdown that does not wait for it would return before.
  const lingering =
    (hold: ReturnType<typeof gate>, exit: ReturnType<typeof gate>, answer: Outcome) =>
    (call: Call): Promise<Outcome> =>
      new Promise((settle) => {
        hold.enter()
        const stop = () => void exit.promise.then(() => settle({ killed: true, code: 143 }))
        if (call.signal?.aborted) return stop()
        call.signal?.addEventListener("abort", stop, { once: true })
        void hold.promise.then(() => settle(answer))
      })

  /** Whether the promise has settled after the other work queued so far has run. */
  const settledSoon = async (promise: Promise<unknown>): Promise<boolean> => {
    let settled = false
    void promise.then(() => void (settled = true))
    await Bun.sleep(30)
    return settled
  }

  test("session_shutdown settles only after the stopped command has exited, awaiting nothing else", async () => {
    const hold = gate()
    const exit = gate()
    const inner = healthy("/missing")
    const api = fakeApi((call, runtime) =>
      call.command === "git" ? lingering(hold, exit, {})(call) : inner(call, runtime),
    )
    createExtension({
      packageRoot: PACKAGE_ROOT,
      env: {},
      platform: "linux",
      bunSearch: BUN_SEARCH,
    })(api.pi)
    // Pi does not wait for the session_start handler, and neither does this test.
    const started = api.emit("session_start", { reason: "startup" })
    await hold.entered
    expect(api.running.count).toBe(1)
    const shutdown = api.emit("session_shutdown", { reason: "quit" })
    expect(await settledSoon(shutdown)).toBe(false)
    expect(api.running.count).toBe(1)
    exit.open()
    await shutdown
    expect(api.running.count).toBe(0)
    await started
  })

  test("a command that never exits is given up on after the grace, and the shutdown does not hang", async () => {
    const hold = gate()
    const inner = healthy("/missing")
    // It ignores the signal, as a process whose grandchild holds the pipes does.
    const api = fakeApi((call, runtime) =>
      call.command === "git" ? new Promise<Outcome>(() => hold.enter()) : inner(call, runtime),
    )
    createExtension({
      packageRoot: PACKAGE_ROOT,
      env: {},
      platform: "linux",
      bunSearch: BUN_SEARCH,
      graceMs: 50,
    })(api.pi)
    const started = api.emit("session_start", { reason: "startup" })
    await hold.entered
    await api.emit("session_shutdown", { reason: "quit" })
    await started
    expect(api.running.count).toBe(1)
  })
})

describe("asking git where the project is", () => {
  test("git starts in the package's folder, never the project's, and the project is an absolute argument", async () => {
    const relative = join("relative", "project")
    const { api } = await run(healthy("/missing"), { cwd: relative })
    const git = api.calls.filter((call) => call.command === "git")
    expect(git.map(({ args, cwd }) => ({ args, cwd }))).toEqual([
      { args: ["-C", resolve(relative), "rev-parse", "--show-toplevel"], cwd: PACKAGE_ROOT },
    ])
  })

  test("a failure that does not say the project is no repository fails closed as the notice", async () => {
    for (const [outcome, reason] of [
      [{ killed: true, code: 143 }, "timed out"],
      [
        { code: 128, stderr: "fatal: detected dubious ownership in repository at '/work'\n" },
        "dubious ownership",
      ],
    ] as const) {
      const { api, delivered } = await run((call, runtime) =>
        call.command === "git" ? outcome : healthy("/unused")(call, runtime),
      )
      expect(delivered?.message?.customType).toBe(NOTICE_MESSAGE)
      expect(delivered?.message?.content).toContain(reason)
      // Only the user's own config was read: nothing guessed at the project's config or state.
      expect(startedWith(api.calls)).toEqual(["config"])
    }
  })
})

describe("finding Bun", () => {
  /** What the lookup finds on a machine whose files are exactly `files`, all executable but `plain`. */
  const found = (
    platform: "linux" | "win32",
    env: Record<string, string>,
    files: ReadonlyArray<string>,
    plain: ReadonlyArray<string> = [],
  ) => {
    const lookup = findBun(platform, platform === "win32" ? win32 : posix, {
      env,
      exists: (path) => files.includes(path),
      executable: (path) => !plain.includes(path),
    })
    return lookup.found ? lookup.program : undefined
  }

  test("PATH comes first in its order, then $BUN_INSTALL/bin, then ~/.bun/bin, whatever cannot run left out", () => {
    const env = { PATH: "/a:/b", BUN_INSTALL: "/opt/bun", HOME: "/home/me" }
    const files = ["/a/bun", "/b/bun", "/opt/bun/bin/bun", "/home/me/.bun/bin/bun"]
    for (const [at, file] of files.entries()) {
      expect(found("linux", env, files.slice(at))).toBe(file)
      expect(found("linux", env, files, files.slice(0, at))).toBe(file)
    }
    expect(found("linux", env, files, files)).toBeUndefined()
  })

  test("a relative or empty PATH entry is not searched: it would name a place under the working directory", () => {
    const planted = ["bin/bun", "node_modules/.bin/bun", "../x/bun", "bun", "/a/bun"]
    expect(found("linux", { PATH: ":bin:./node_modules/.bin:../x:.:/a" }, planted)).toBe("/a/bun")
    expect(found("linux", { PATH: "bin:." }, planted)).toBeUndefined()
    expect(
      found("win32", { Path: 'bin;.\\x;C:bun;\\rooted;"rel";C:\\ok' }, [
        "bin\\bun.exe",
        "x\\bun.exe",
        "C:bun\\bun.exe",
        "\\rooted\\bun.exe",
        "rel\\bun.exe",
        "C:\\ok\\bun.exe",
      ]),
    ).toBe("C:\\ok\\bun.exe")
  })

  test("on Windows it is bun.exe before the bun.cmd of the same folder, with USERPROFILE as the home and a case-blind Path", () => {
    const env = { Path: 'C:\\a;"C:\\b c"', USERPROFILE: "C:\\Users\\me" }
    const files = ["C:\\b c\\bun.exe", "C:\\b c\\bun.cmd", "C:\\Users\\me\\.bun\\bin\\bun.exe"]
    for (const [at, file] of files.entries())
      expect(found("win32", env, files.slice(at))).toBe(file)
  })
})

describe("a Windows package root", () => {
  const WINDOWS_ROOT = "C:\\Users\\me\\pkg"

  const WINDOWS = { packageRoot: WINDOWS_ROOT, platformPath: win32, platform: "win32" } as const

  test("pi starts through cmd.exe, since Node cannot start its pi.cmd shim without a shell", async () => {
    const { api } = await run(healthy("/missing"), { ...WINDOWS, startOnly: true })
    await probesEnded(api, 2)
    const probes = api.calls.filter((call) => probeArgs(call) !== undefined)
    expect(probes.map((call) => call.command)).toEqual(["cmd.exe", "cmd.exe"])
    expect(probes.map((call) => call.args.slice(0, 5))).toEqual([
      ["/d", "/s", "/c", "call", "pi"],
      ["/d", "/s", "/c", "call", "pi"],
    ])
    expect(probes.map((call) => probeArgs(call)?.[0])).toEqual(["auth", "--list-models"])
    for (const call of probes) expect(call.cwd).toBe(WINDOWS_ROOT)
    expect(api.calls.some((call) => call.command === "pi")).toBe(false)
  })

  test("cmd.exe's not-found code says nothing about the provider, as a missing pi does elsewhere", async () => {
    for (const code of [CMD_NOT_FOUND, 1]) {
      const { api } = await run(healthy("/missing"), {
        ...WINDOWS,
        pi: () => ({ code, stderr: "pi is not recognized" }),
        startOnly: true,
      })
      await probesEnded(api, 1)
      expect(await nextMessages(api)).toHaveLength(code === 1 ? 1 : 0)
    }
  })

  test("the root gets powershell beside bash on Windows, and not elsewhere", async () => {
    // A fresh list for each run: the fake API edits the active tools in place.
    const options = () => ({
      activeTools: ["read", "bash", "write", "edit"],
      allTools: ["read", "bash", "write", "edit", "powershell", "codemode"],
    })
    const windows = await run(healthy("/missing"), { ...WINDOWS, ...options() })
    expect(windows.api.toolSets).toEqual([
      ["read", "bash", "write", "edit", "codemode", "powershell"],
    ])
    const elsewhere = await run(healthy("/missing"), options())
    expect(elsewhere.api.toolSets).toEqual([["read", "bash", "write", "edit", "codemode"]])
  })
})

describe("telling a child from the root", () => {
  test("<name>#<id> is that specialist, and any other session is not a child", () => {
    for (const name of [
      ...SPECIALIST_NAMES,
      ...SCREEN_SPECIALIST_NAMES,
      // Started under an old role name, before an update.
      "worker-implementation",
    ])
      expect(childAgent(`${name}#a1b2c3d4`)).toBe(name)
    for (const name of [
      undefined,
      "default-writer",
      "my chat#1",
      "#a1b2c3d4",
      "general-purpose-screen#a1b2c3d4",
    ])
      expect(childAgent(name)).toBeUndefined()
  })

  test("a child fills the package folder into its prompt and leaves the root's process variables alone", async () => {
    const prompt = `run ${PI_ROOT_PLACEHOLDER}/scripts/holyagent-cli.js status, then ${PI_ROOT_PLACEHOLDER}/scripts/holyagent-cli.js rg x .`
    const { delivered, env } = await run(healthy("/missing"), {
      sessionName: "default-writer#a1b2c3d4",
      activeTools: ["SubagentWorkflow", "codemode"],
      systemPrompt: prompt,
      packageRoot: "C:\\Users\\me\\pkg",
      platformPath: win32,
      platform: "win32",
      env: {},
    })
    expect(delivered?.systemPrompt).toBe(fillPackageRoot(prompt, "C:\\Users\\me\\pkg", win32))
    expect(delivered?.systemPrompt).toBe(
      "run bun --no-env-file --config='C:/Users/me/pkg/scripts/empty-bunfig.toml' 'C:/Users/me/pkg/scripts/holyagent-cli.js' status, then bun --no-env-file --config='C:/Users/me/pkg/scripts/empty-bunfig.toml' 'C:/Users/me/pkg/scripts/holyagent-cli.js' rg x .",
    )
    // The wrapper of a Windows root is not the one the fake answers for, so the config is
    // unreadable and the provider's variables are the defaults'; the host and the worker cap are
    // the root's alone.
    expect(env).toEqual(providerEnv(DEFAULTS))
  })

  const NO_BUN: BunSearch = { env: { PATH: "/stub/bin" }, exists: () => false }
  const CLI_PROMPT = `run ${PI_ROOT_PLACEHOLDER}/scripts/holyagent-cli.js status`
  const child = (options: Parameters<typeof run>[1]) =>
    run(healthy("/missing"), {
      sessionName: "default-writer#a1b2c3d4",
      activeTools: ["SubagentWorkflow", "codemode"],
      systemPrompt: CLI_PROMPT,
      packageRoot: "/pkg",
      ...options,
    })

  test("with no Bun on the machine, a child's commands name the Node the extension is given, with `/` separators on every system", async () => {
    // Built with the host's path module: a `\` path on Windows, which the command writes with `/`.
    const { delivered } = await child({ bunSearch: NO_BUN, node: join("/opt/node", "bin", "node") })
    expect(delivered?.systemPrompt).toBe(
      "run '/opt/node/bin/node' --disable-warning=ExperimentalWarning '/pkg/scripts/holyagent-cli.js' status",
    )
  })

  test("a Bun that exists but cannot be started is named in a notice to the root, which runs on Node meanwhile", async () => {
    // cmd.exe would read the % in the package folder as syntax, so the bun.cmd shim is refused.
    const { results } = await run(healthy("/missing"), {
      platform: "win32",
      platformPath: win32,
      packageRoot: "C:\\Users\\me\\100%\\pkg",
      bunSearch: {
        env: { Path: "C:\\npm" },
        exists: (path) => path === "C:\\npm\\bun.cmd",
      },
      node: "C:\\node\\node.exe",
    })
    const notices = JSON.stringify(results)
    expect(notices).toContain("Bun was found but cannot be started")
    expect(notices).toContain("runs on Node meanwhile")
    // With no Bun at all there is nothing to fix: no notice, only the Node start.
    const none = await run(healthy("/missing"), {
      bunSearch: NO_BUN,
      node: "/opt/node/bin/node",
    })
    expect(JSON.stringify(none.results)).not.toContain("Node meanwhile")
  })

  test("the Node is the process's own executable except on Bun", () => {
    expect(nodeExecutable({ node: "22.13.0" }, "/usr/bin/node")).toBe("/usr/bin/node")
    expect(nodeExecutable({ node: "22.13.0", bun: "1.4.4" }, "/usr/bin/bun")).toBeUndefined()
    expect(nodeExecutable({}, "/usr/bin/pi")).toBe("/usr/bin/pi")
  })

  test("a Bun found where a shell does not look (~/.bun/bin, off the PATH) is named by its full path, quoted; one on the PATH stays `bun`", async () => {
    const bunHome = "/home/me with 'quote/.bun/bin/bun"
    const home: BunSearch = {
      env: { PATH: "/usr/bin", HOME: "/home/me with 'quote" },
      exists: (path) => path === bunHome,
      executable: () => true,
    }
    // POSIX paths on every OS, so the search joins `~/.bun/bin` the way this fixture names it.
    const { delivered } = await child({
      bunSearch: home,
      platformPath: posix,
    })
    expect(delivered?.systemPrompt).toBe(
      `run '/home/me with '"'"'quote/.bun/bin/bun' --no-env-file --config='/pkg/scripts/empty-bunfig.toml' '/pkg/scripts/holyagent-cli.js' status`,
    )
    const onPath = await child({ bunSearch: BUN_SEARCH })
    expect(onPath.delivered?.systemPrompt).toBe(
      "run bun --no-env-file --config='/pkg/scripts/empty-bunfig.toml' '/pkg/scripts/holyagent-cli.js' status",
    )
  })

  test.skipIf(process.platform === "win32")(
    "Unix prompt commands execute the installed agent bundle with their arguments",
    async () => {
      const directory = await mkdtemp(join(tmpdir(), "holyagent-prompt-"))
      try {
        const root = join(directory, "My Apps' $(touch injected); package")
        const scripts = join(root, "scripts")
        await mkdir(scripts, { recursive: true })
        await Bun.write(join(scripts, "empty-bunfig.toml"), "")
        await Bun.write(
          join(scripts, "holyagent-cli.js"),
          'console.log(Bun.argv.slice(2).join("\\n"))',
        )
        for (const prompt of [
          "`holyagent-cli status --project 'my project'`",
          `${PI_ROOT_PLACEHOLDER}/scripts/holyagent-cli.js status --project 'my project'`,
        ]) {
          const command = fillPackageRoot(prompt, root).replaceAll("`", "")
          const child = Bun.spawn(["sh", "-c", command], {
            cwd: directory,
            stdout: "pipe",
            stderr: "pipe",
          })
          expect(await child.exited).toBe(0)
          expect(await new Response(child.stdout).text()).toBe("status\n--project\nmy project\n")
        }
        expect(await Bun.file(join(directory, "injected")).exists()).toBe(false)
      } finally {
        await removeTemporary(directory)
      }
    },
  )
})

describe("the host and process variables", () => {
  const TOOLS = ["read", "bash", "SubagentWorkflow", "codemode"]
  const rootEnv = toolArgs(DEFAULTS, "root").env

  test("the names are the ones the holyagent CLI reads", () => {
    expect(HOST_ENV).toBe(HOST_VARIABLE)
    expect(WORKFLOWS_ENV).toBe(WORKFLOWS_VARIABLE)
  })

  test("before the root's run: host pi, workflows from the active tools, the worker cap and the long cache", async () => {
    const { env } = await run(healthy("/missing"), { activeTools: TOOLS, env: {} })
    expect(env).toEqual({
      HOLYAGENT_HOST: "pi",
      HOLYAGENT_WORKFLOWS: "1",
      ...rootEnv,
      ...providerEnv(DEFAULTS),
      PI_CACHE_RETENTION: "long",
    })
    // The worker cap, and Billion Context's guardrails off while the bash tool runs on just-bash.
    expect(Object.keys(rootEnv)).toEqual([
      "PI_CODEMODE_MAX_WORKERS",
      "BILI_GUARDRAIL_BASH_TIMEOUT",
      "BILI_GUARDRAIL_MAX_OUTPUT_BYTES",
      "BILI_GUARDRAIL_REPETITION",
    ])
    expect(CACHE_RETENTION_ENV).toBe("PI_CACHE_RETENTION")
  })

  test("workflows are read again at each run, and the other variables are set once", async () => {
    const env: Record<string, string | undefined> = {}
    const active: Array<string> = ["read", "codemode"]
    const api = fakeApi(healthy("/missing"), undefined, SESSION_CWD, { activeTools: active })
    createExtension({ packageRoot: PACKAGE_ROOT, env, platform: "linux", bunSearch: BUN_SEARCH })(
      api.pi,
    )
    await api.emit("session_start", { reason: "startup" })
    await api.emit("before_agent_start", { prompt: "a" })
    expect(env["HOLYAGENT_WORKFLOWS"]).toBe("0")
    active.push("SubagentWorkflow")
    env["PI_CACHE_RETENTION"] = "short"
    await api.emit("before_agent_start", { prompt: "b" })
    expect(env["HOLYAGENT_WORKFLOWS"]).toBe("1")
    expect(env["PI_CACHE_RETENTION"]).toBe("short")
  })

  test("a value the user already set wins over the config's", async () => {
    const { env } = await run(healthy("/missing"), {
      env: { PI_CODEMODE_MAX_WORKERS: "9", PI_CACHE_RETENTION: "none" },
    })
    expect(env["PI_CODEMODE_MAX_WORKERS"]).toBe("9")
    expect(env["PI_CACHE_RETENTION"]).toBe("none")
  })

  test("a specialist's request keeps the one-hour cache unless the user asks for the short one", async () => {
    const payload = {
      system: [{ type: "text", text: "s", cache_control: { type: "ephemeral", ttl: "1h" } }],
      messages: [
        {
          role: "user",
          content: [{ type: "text", text: "u", cache_control: { type: "ephemeral", ttl: "1h" } }],
        },
      ],
    }
    const short = {
      system: [{ type: "text", text: "s", cache_control: { type: "ephemeral" } }],
      messages: [
        {
          role: "user",
          content: [{ type: "text", text: "u", cache_control: { type: "ephemeral" } }],
        },
      ],
    }
    const send = async (options: Parameters<typeof run>[1]) => {
      const { api } = await run(healthy("/missing"), options)
      return api.emit("before_provider_request", { payload })
    }
    expect(
      await send({
        sessionName: "default-writer#a1b2c3d4",
        env: { PI_CACHE_RETENTION: "long", HOLYAGENT_SUBAGENT_CACHE_RETENTION: "short" },
      }),
    ).toEqual([short])
    expect(await send({})).toEqual([undefined])
    expect(
      await send({
        sessionName: "default-writer#a1b2c3d4",
        env: { PI_CACHE_RETENTION: "long" },
      }),
    ).toEqual([undefined])
  })
})

describe("the Agent tool", () => {
  test("every specialist may launch, with or without the screen form", () => {
    for (const name of [...SPECIALIST_NAMES, ...SCREEN_SPECIALIST_NAMES])
      expect(
        refuseNonSpecialist({ toolName: AGENT_TOOL, input: { subagent_type: name } }),
        name,
      ).toBeUndefined()
  })

  test("a type outside the base agents and their screen forms is refused with the names that are allowed", () => {
    for (const type of [
      "general-purpose",
      "Explore",
      "my-reviewer",
      "Worker-Implementation",
      "",
      "default-writer-screen-screen",
      "screen",
      "light-reader-screens",
    ]) {
      const result = refuseNonSpecialist({ toolName: AGENT_TOOL, input: { subagent_type: type } })
      expect(result?.block).toBe(true)
      expect(result?.reason).toContain(SPECIALIST_NAMES.join(", "))
    }
    expect(refuseNonSpecialist({ toolName: AGENT_TOOL, input: {} })?.reason).toStartWith(
      "No agent type given",
    )
  })

  test("a resume names an existing agent, so its type is not checked", () => {
    expect(
      refuseNonSpecialist({
        toolName: AGENT_TOOL,
        input: { subagent_type: "general-purpose", resume: "agent-1" },
      }),
    ).toBeUndefined()
    // A blank resume names no agent, so the type is checked as for any launch.
    for (const resume of ["", "  ", undefined, 7])
      expect(
        refuseNonSpecialist({
          toolName: AGENT_TOOL,
          input: { subagent_type: "general-purpose", resume },
        })?.block,
      ).toBe(true)
  })
})

const META = "export const meta = { name: 'w', description: 'd' }\n"
const workflowScript = (...agentTypes: ReadonlyArray<string | undefined>): string =>
  `${META}const out = await parallel([${agentTypes
    .map(
      (type, at) =>
        `() => agent('task ${at}', ${type === undefined ? "{ label: 'x' }" : `{ agentType: '${type}' }`})`,
    )
    .join(", ")}])\nreturn out`

const refusedWorkflow = (input: Record<string, unknown>) =>
  Effect.runPromise(refuseNonSpecialistWorkflow({ toolName: WORKFLOW_TOOL, input }))

describe("the SubagentWorkflow tool", () => {
  test("no script, and a script that cannot be read, is refused", async () => {
    for (const input of [{}, { script: "  " }, { script: "agent(" }])
      expect((await refusedWorkflow(input))?.block).toBe(true)
  })

  test("a script whose every agent() names a specialist by literal agentType may run", async () => {
    for (const names of [SPECIALIST_NAMES, SCREEN_SPECIALIST_NAMES])
      expect(await refusedWorkflow({ script: workflowScript(...names) })).toBeUndefined()
  })

  test("a script that starts a default, a foreign or a computed agent is refused", async () => {
    const scripts = [
      workflowScript(undefined),
      workflowScript("default-writer", undefined),
      workflowScript("general-purpose"),
      workflowScript("light-reader-screens"),
      workflowScript("holyagent:default-writer"),
      `${META}const type = 'default-writer'\nreturn await agent('x', { agentType: type })`,
    ]
    for (const script of scripts) {
      const result = await refusedWorkflow({ script })
      expect(result?.block).toBe(true)
      expect(result?.reason).toContain(SPECIALIST_NAMES.join(", "))
    }
  })

  test("any input but script and args is refused, though the script alone would pass", async () => {
    const script = workflowScript("light-reader")
    expect(await refusedWorkflow({ script, args: { entries: [] } })).toBeUndefined()
    for (const extra of [
      { name: "saved" },
      { scriptPath: "w.js" },
      { resume: "run-1" },
      { x: 1 },
    ]) {
      const result = await refusedWorkflow({ script, ...extra })
      expect(result?.block).toBe(true)
      expect(result?.reason).toContain("inline `script`")
    }
  })
})

describe("the gates and pi.enable", () => {
  const refusing = [
    { toolName: AGENT_TOOL, input: { subagent_type: "general-purpose" } },
    { toolName: WORKFLOW_TOOL, input: { script: workflowScript(undefined) } },
    // The snake_case names the instructions give reach the same gates.
    { toolName: "agent", input: { subagent_type: "general-purpose" } },
    { toolName: "subagent_workflow", input: { script: workflowScript(undefined) } },
  ]

  const withUserOff = async (use: (cwd: string) => Promise<void>) => {
    const cwd = await mkdtemp(join(tmpdir(), "holyagent-user-off-"))
    try {
      expect(spawnSync("git", ["-C", cwd, "rev-parse", "--show-toplevel"]).status).not.toBe(0)
      await mkdir(join(cwd, ".holyagent"))
      await writeFile(join(cwd, ".holyagent", "config.json"), DISABLED)
      await use(cwd)
    } finally {
      await rm(cwd, { recursive: true, force: true })
    }
  }

  test("pi.enable false in the project's config alone leaves both gates on, and the context off", async () => {
    // The merged call names the project's state folder; the user's file is read alone, with none.
    const { api, delivered } = await run((call, runtime) =>
      runtime[0] === "config"
        ? { stdout: runtime.length > 1 ? DISABLED : CONFIG }
        : healthy("/missing")(call, runtime),
    )
    expect(delivered?.message).toBeUndefined()
    for (const event of refusing)
      expect(await api.emit("tool_call", event)).toEqual([expect.objectContaining({ block: true })])
  })

  test("a config that cannot be read leaves both gates on", async () => {
    const { api } = await run(
      healthy("/missing", { config: { code: 4, stderr: "error: ConfigInvalid: broken\n" } }),
    )
    for (const event of refusing)
      expect(await api.emit("tool_call", event)).toEqual([expect.objectContaining({ block: true })])
  })

  test("pi.enable false in the user's config lifts the gates", async () => {
    await withUserOff(async (cwd) => {
      const { api } = await run(
        (call, runtime) =>
          runtime[0] === "config" ? { stdout: DISABLED } : healthy("/missing")(call, runtime),
        { cwd, env: { HOME: cwd } },
      )
      for (const event of refusing) expect(await api.emit("tool_call", event)).toEqual([undefined])
    })
  })
})

describe("a child that settles without a usable report", () => {
  const assistant = (
    stopReason: string,
    content: ReadonlyArray<object>,
  ): Parameters<typeof failedFinalMessage>[0] =>
    ({ role: "assistant", content, stopReason, model: "m", usage: {} }) as never

  const text = (value: string) => ({ type: "text", text: value })

  test("an empty final message fails, with the reason", () => {
    for (const content of [
      [],
      [text("")],
      [text("  \n")],
      [{ type: "thinking", thinking: "hm" }],
    ]) {
      expect(failedFinalMessage(assistant("stop", content))).toMatchObject({
        stopReason: "error",
        errorMessage: EMPTY_REPORT,
      })
    }
  })

  test("a length stop fails even with text, and keeps the text for the partial output", () => {
    const failed = failedFinalMessage(assistant("length", [text("result: half")]))
    expect(failed).toMatchObject({ stopReason: "error", errorMessage: CUT_OFF_REPORT })
    expect((failed as { content: unknown }).content).toEqual([text("result: half")])
  })

  test("a complete report, a tool call, an error and a user message are left alone", () => {
    expect(failedFinalMessage(assistant("stop", [text("result: done")]))).toBeUndefined()
    expect(
      failedFinalMessage(assistant("toolUse", [{ type: "toolCall", id: "1", name: "bash" }])),
    ).toBeUndefined()
    expect(
      failedFinalMessage(assistant("length", [{ type: "toolCall", id: "1", name: "bash" }])),
    ).toBeUndefined()
    expect(failedFinalMessage(assistant("error", []))).toBeUndefined()
    expect(failedFinalMessage(assistant("aborted", []))).toBeUndefined()
    expect(
      failedFinalMessage({ role: "user", content: "hi", timestamp: 1 } as never),
    ).toBeUndefined()
  })

  test("Pi is given the failed message for a child and nothing for the root", async () => {
    const event = { message: assistant("stop", []) }
    const child = await run(healthy("/missing"), { sessionName: "default-writer#a1b2c3d4" })
    expect(await child.api.emit("message_end", event)).toEqual([
      { message: expect.objectContaining({ stopReason: "error", errorMessage: EMPTY_REPORT }) },
    ])
    const root = await run(healthy("/missing"))
    expect(await root.api.emit("message_end", event)).toEqual([undefined])
  })
})

/** A theme that marks nothing, so a drawn line reads as plain text. */
const PLAIN_THEME = { fg: (_color: string, text: string) => text, bold: (text: string) => text }

/** The tool's own renderers, as the package registers them: drawing a call evaluates its script. */
const evaluatingRenderers = (evaluated: Array<string>): ToolRenderers => ({
  renderCall: (args) => {
    evaluated.push(String((args as { script?: unknown }).script))
    throw new Error("the package drew the call")
  },
  renderResult: () => ({ render: () => ["card"], invalidate: () => undefined }),
})

/** The lines the resolved renderers draw for a workflow call with `script`. */
const drawnCall = (script: unknown, evaluated: Array<string> = []): ReadonlyArray<string> => {
  const resolved = workflowRenderers(WORKFLOW_TOOL, () => evaluatingRenderers(evaluated))
  const component = resolved?.renderCall?.({ script }, PLAIN_THEME as never, {} as never)
  return component?.render(120) ?? []
}

describe("drawing a SubagentWorkflow call", () => {
  // The package draws a call by evaluating the meta fragment on the host, and Pi draws a call on
  // every streamed update, before the tool_call gate: nothing in the script may run.
  const EXPLOITS = [
    '{ description: this.constructor.constructor("return process")() }',
    '{ name: (globalThis.__holyagentEvaluated = "call", "x") }',
    '{ get name() { globalThis.__holyagentEvaluated = "getter"; return "x" } }',
  ]

  test("a script's meta is never evaluated, and draws the default line", () => {
    const globals = globalThis as { __holyagentEvaluated?: string }
    delete globals.__holyagentEvaluated
    for (const meta of EXPLOITS) {
      const evaluated: Array<string> = []
      const script = `export const meta = ${meta}\nawait agent('p', { agentType: 'default-writer' })`
      expect(drawnCall(script, evaluated).join("\n")).toMatch(/workflow\s*$/)
      expect(evaluated).toEqual([])
      expect(globals.__holyagentEvaluated).toBeUndefined()
    }
  })

  test("a name is drawn on one line, cut, and without its control and format characters", () => {
    const line = (name: string) =>
      workflowCallLine({ script: `export const meta = { name: '${name}' }` }, PLAIN_THEME)
    expect(line("re\\x1b\\u202e\\u200b\\u2060lease \\n\\u00fc")).toMatch(/re lease {1,2}\u00fc$/)
    expect(line("x".repeat(200)).length).toBeLessThan(WORKFLOW_TOOL.length + 100)
  })

  test("the result card and every other tool keep what Pi would use", () => {
    const base = evaluatingRenderers([])
    const resolved = workflowRenderers(WORKFLOW_TOOL, () => base)
    expect(resolved?.renderResult).toBe(base.renderResult)
    expect(workflowRenderers("bash", () => base)).toBe(base)
    expect(workflowRenderers("bash", () => undefined)).toBeUndefined()
    expect(workflowRenderers(WORKFLOW_TOOL, () => undefined)).toBeUndefined()
  })

  test("the extension registers the resolver in every session, a child's and a disabled one's too", () => {
    for (const session of [{}, { name: "default-writer#a1b2c3d4" }]) {
      const api = fakeApi(healthy("/missing"), undefined, SESSION_CWD, session)
      createExtension({
        packageRoot: PACKAGE_ROOT,
        env: {},
        platform: "linux",
        bunSearch: BUN_SEARCH,
      })(api.pi)
      expect(api.renderers).toEqual([workflowRenderers])
    }
  })
})

/** Waits until the provider probes ended: `count` of them ran and none is left running. */
const probesEnded = async (api: ReturnType<typeof fakeApi>, count: number) => {
  const probes = () => api.calls.filter((call) => probeArgs(call) !== undefined).length
  for (let tries = 0; tries < 400 && (probes() < count || api.running.count > 0); tries++)
    await Bun.sleep(5)
  expect(probes()).toBe(count)
  // The probe's result is stored a few microtasks after its last command ends.
  await Bun.sleep(20)
}

/** The messages the handlers of one more run return, without the system prompt. */
const nextMessages = async (
  api: ReturnType<typeof fakeApi>,
): Promise<Array<Delivered["message"]>> =>
  (
    (await api.emit("before_agent_start", { prompt: "next", systemPrompt: "p" })) as Array<
      Delivered | undefined
    >
  ).flatMap((result) => (result?.message === undefined ? [] : [result.message]))

const piCalls = (api: ReturnType<typeof fakeApi>) =>
  api.calls.flatMap((call) => probeArgs(call)?.join(" ") ?? [])

describe("the root's system prompt", () => {
  const PI_PROMPT = "Pi's own prompt, with AGENTS.md and the skills"
  const filledPrompt = fillPackageRoot(PI_ROOT_PROMPT, PACKAGE_ROOT)

  test("is the Kimi root prompt with the package folder filled, in front of Pi's own", async () => {
    const { delivered } = await run(healthy("/missing"), { systemPrompt: PI_PROMPT })
    expect(delivered?.systemPrompt).toBe(`${filledPrompt}\n\n${PI_PROMPT}`)
    expect(delivered?.systemPrompt).not.toContain(PI_ROOT_PLACEHOLDER)
    expect(delivered?.systemPrompt).toContain(`${toPosix(PACKAGE_ROOT)}/scripts/holyagent-cli.js`)
  })

  test("is not given to a specialist or a plain session, nor to a child", async () => {
    for (const flag of ["specialist", "session"])
      expect((await run(healthy("/missing"), { flag })).delivered?.systemPrompt).toBeUndefined()
    const child = await run(healthy("/missing"), {
      sessionName: "default-reader#a1b2c3d4",
      systemPrompt: PI_PROMPT,
    })
    expect(child.delivered?.systemPrompt).toBeUndefined()
  })

  test("is given when the collection fails, beside the notice", async () => {
    const broken: ReadonlyArray<readonly [string, Responder, { flag?: string }]> = [
      [
        "a config the loader refuses",
        (call, runtime) =>
          runtime[0] === "config"
            ? { code: 4, stderr: "error: bad\n" }
            : healthy("/missing")(call, runtime),
        {},
      ],
      [
        "a config with an unknown key",
        (call, runtime) =>
          runtime[0] === "config"
            ? { stdout: `${JSON.stringify({ pi: {}, extra: 1 })}\n` }
            : healthy("/missing")(call, runtime),
        {},
      ],
      [
        "a git that fails",
        (call, runtime) =>
          call.command === "git" ? { code: 1 } : healthy("/missing")(call, runtime),
        {},
      ],
      ["an unknown role", healthy("/missing"), { flag: "nonsense" }],
      ["a status that fails", healthy("/missing", { status: { code: 3 } }), {}],
    ]
    for (const [label, responder, options] of broken) {
      const { delivered } = await run(responder, { systemPrompt: PI_PROMPT, ...options })
      expect(delivered?.message?.customType, label).toBe(NOTICE_MESSAGE)
      expect(delivered?.systemPrompt, label).toBe(`${filledPrompt}\n\n${PI_PROMPT}`)
    }
  })
})

describe("the root's tools", () => {
  const ACTIVE = ["read", "bash", "write", "edit", "todo", "moonshot_search", "computer_use_click"]

  test("are its active selection plus codemode, minus the tools it excludes", async () => {
    const { api } = await run(healthy("/missing"), {
      activeTools: [...ACTIVE],
      allTools: [...ACTIVE, "codemode", "moonshot_fetch"],
    })
    expect(api.toolSets).toEqual([["read", "bash", "write", "edit", "todo", "codemode"]])
  })

  test("a compaction leaves a change the user made to the tools", async () => {
    const { api } = await run(healthy("/missing"), { activeTools: [...ACTIVE] })
    api.pi.setActiveTools(["read", "write"])
    await api.emit("session_compact", { reason: "manual" })
    await api.emit("before_agent_start", { prompt: "x", systemPrompt: "p" })
    expect(api.pi.getActiveTools()).toEqual(["read", "write"])
  })

  test("a child, a specialist and a plain session keep the tools they have", async () => {
    for (const options of [
      { sessionName: "default-writer#a1b2c3d4" },
      { flag: "specialist" },
      { flag: "session" },
    ]) {
      const { api } = await run(healthy("/missing"), { activeTools: [...ACTIVE], ...options })
      expect(api.toolSets).toEqual([])
      expect(api.pi.getActiveTools()).toEqual(ACTIVE)
    }
  })

  test("a setActiveTools that throws is reported beside the status, which it does not replace", async () => {
    const directory = await mkdtemp(join(tmpdir(), "holyagent-pi-tools-"))
    const { api, delivered } = await run(healthy(directory), {
      activeTools: [...ACTIVE],
      toolsFail: new Error("no such loadout"),
      startOnly: true,
    })
    expect(delivered).toBeUndefined()
    const messages = await nextMessages(api)
    expect(messages.map((message) => message?.customType)).toEqual([
      CONTEXT_MESSAGE,
      NOTICE_MESSAGE,
    ])
    expect(messages[1]?.content).toContain("no such loadout")
    expect(await nextMessages(api)).toEqual([])
    await removeTemporary(directory)
  })

  test("a compaction that stops the start's collection does the start's work, once", async () => {
    const hold = gate()
    const inner = healthy("/missing")
    let first = true
    const api = fakeApi(
      (call, runtime) => {
        if (runtime[0] !== "status" || !first) return inner(call, runtime)
        first = false
        return gated(hold, { stdout: STATUS }, call.signal)
      },
      undefined,
      SESSION_CWD,
      { activeTools: [...ACTIVE] },
    )
    createExtension({
      packageRoot: PACKAGE_ROOT,
      env: {},
      platform: "linux",
      bunSearch: BUN_SEARCH,
    })(api.pi)
    const started = api.emit("session_start", { reason: "startup" })
    await hold.entered
    await api.emit("session_compact", { reason: "threshold" })
    await started
    await probesEnded(api, 2)
    expect(api.toolSets).toEqual([["read", "bash", "write", "edit", "todo", "codemode"]])
    expect(piCalls(api)).toEqual(["auth check --provider kimi-coding --json", "--list-models"])
    await api.emit("session_compact", { reason: "threshold" })
    await Bun.sleep(20)
    expect(api.toolSets).toHaveLength(1)
    expect(piCalls(api)).toHaveLength(2)
  })
})

describe("the root's excluded tools", () => {
  const call = (toolName: string, extra: object = {}) => ({
    toolName,
    toolCallId: "call-1/1",
    input: {},
    ...extra,
  })
  const blocked = [expect.objectContaining({ block: true })]
  // The tools Pi lets a codemode script call whether or not they are active: the computer-use
  // tools beyond the core set and pi-web-kit's, registered `deferred`.
  const DEFERRED = [
    "computer_use_scroll",
    "computer_use_get_screen_size",
    "web_search",
    "web_fetch",
  ]
  // fff's tools under both name sets: override mode's, and the default mode's, which the package also
  // registers under `--fff-mode`, `PI_FFF_MODE` and a working directory it does not index.
  const FFF = ["grep", "find", "multi_grep", "ffgrep", "fffind", "fff-multi-grep"]
  const EXCLUDED = ["computer_use_click", "moonshot_search", "moonshot_fetch"]
  const webKit = JSON.stringify({
    ...DEFAULTS,
    pi: { ...DEFAULTS.pi, features: { ...DEFAULTS.pi.features, web: "pi-web-kit" } },
  })

  test("a call to one is refused for the root, from the model and from a codemode script", async () => {
    const { api } = await run(healthy("/missing"))
    for (const name of EXCLUDED) {
      expect(await api.emit("tool_call", call(name))).toEqual(blocked)
      // A script's call carries the id of the codemode call that made it.
      expect(await api.emit("tool_call", call(name, { parentToolCallId: "call-1" }))).toEqual(
        blocked,
      )
    }
    for (const name of ["read", "bash", "write", "edit", "codemode", "todo", ...FFF])
      expect(await api.emit("tool_call", call(name))).toEqual([undefined])
    for (const name of ["write", "edit"])
      expect(await api.emit("tool_call", call(name, { parentToolCallId: "call-1" }))).toEqual([
        undefined,
      ])
  })

  test("the deferred tools stay refused though no longer active, and pi-web-kit's follow the config", async () => {
    const { api } = await run(
      (call, runtime) =>
        runtime[0] === "config" ? { stdout: webKit } : healthy("/missing")(call, runtime),
      { activeTools: ["read", ...DEFERRED] },
    )
    expect(api.pi.getActiveTools()).not.toContain("web_search")
    for (const name of DEFERRED)
      expect(await api.emit("tool_call", call(name, { parentToolCallId: "call-1" }))).toEqual(
        blocked,
      )
    // The defaults' exclusions stay whatever the config chooses, so the provider's tools too.
    expect(await api.emit("tool_call", call("moonshot_search"))).toEqual(blocked)
  })

  /** Answers the project's merged `config` call with `merged` and the user's alone with `user`. */
  const configs =
    (merged: string, user: string = CONFIG): Responder =>
    (callOf, runtime) =>
      runtime[0] === "config"
        ? { stdout: runtime.length > 1 ? merged : user }
        : healthy("/missing")(callOf, runtime)
  const project = (pi: object) => JSON.stringify({ ...DEFAULTS, pi: { ...DEFAULTS.pi, ...pi } })
  const featuresOf = (features: object) =>
    project({ features: { ...DEFAULTS.pi.features, ...features } })

  test("a user-level Pi off suppresses aliases even if the merged project says on", async () => {
    const options = {
      activeTools: ["Agent"],
      toolInfo: [
        {
          name: "Agent",
          exposure: "direct",
          description: "fixture",
          parameters: { type: "object" },
          sourceInfo: {
            path: "fixture",
            source: piPackageSource("@tintinweb/pi-subagents"),
            scope: "temporary",
            origin: "package",
          },
        },
      ],
    }
    const enabled = await run(configs(CONFIG, CONFIG), options)
    expect(enabled.api.tools.some((tool) => tool.name === "agent")).toBe(true)
    const disabled = await run(configs(CONFIG, DISABLED), options)
    expect(disabled.api.tools.some((tool) => tool.name === "agent")).toBe(false)
  })

  test("a project can add an exclusion but not take one away", async () => {
    // computerUse off and the pi-web-kit mode each drop patterns from the merged config's own list.
    const { api } = await run(
      configs(featuresOf({ computerUse: false, web: "pi-web-kit" }), CONFIG),
      { activeTools: ["read", "computer_use_click", "moonshot_search", "web_search"] },
    )
    for (const name of [...EXCLUDED, "web_search", "web_fetch"])
      expect(await api.emit("tool_call", call(name))).toEqual(blocked)
    // And the active tools lose them too.
    expect(api.pi.getActiveTools()).not.toContain("computer_use_click")
    expect(api.pi.getActiveTools()).not.toContain("moonshot_search")
  })

  test("the user's own exclusions stay when the project turns HolyAgent off, cannot be read or breaks git", async () => {
    const user = configs(CONFIG, webKit)
    const responders: ReadonlyArray<Responder> = [
      configs(project({ enable: false }), webKit),
      (callOf, runtime) =>
        runtime[0] === "config" && runtime.length > 1
          ? { code: 4, stderr: "error: ConfigInvalid: project\n" }
          : user(callOf, runtime),
      (callOf, runtime) =>
        callOf.command === "git"
          ? { code: 128, stderr: "fatal: invalid gitfile format\n" }
          : user(callOf, runtime),
    ]
    for (const responder of responders) {
      const { api } = await run(responder, { activeTools: ["read", ...DEFERRED] })
      for (const name of [...EXCLUDED, "web_search", "web_fetch"])
        expect(await api.emit("tool_call", call(name))).toEqual(blocked)
      // A project that turns HolyAgent off leaves the tool list alone; the gate still refuses.
      expect(api.pi.getActiveTools().includes("web_search")).toBe(responder === responders[0])
    }
  })

  test("a user config that cannot be read is reported, and the defaults' exclusions stay", async () => {
    const { api } = await run(
      (callOf, runtime) =>
        runtime[0] === "config" && runtime.length === 1
          ? { code: 4, stderr: "error: ConfigInvalid: home\n" }
          : healthy("/missing")(callOf, runtime),
      { startOnly: true },
    )
    for (const name of EXCLUDED) expect(await api.emit("tool_call", call(name))).toEqual(blocked)
    const messages = await nextMessages(api)
    const home = messages.find((message) => message?.customType === NOTICE_MESSAGE)
    expect(home?.content).toContain("home-level config could not be read")
    expect(await nextMessages(api)).toEqual([])
  })

  test("a failing config, git or status leaves the defaults' exclusions", async () => {
    for (const responder of [
      healthy("/missing", { config: { code: 4, stderr: "error: bad\n" } }),
      (callOf: Call, runtime: ReadonlyArray<string>) =>
        callOf.command === "git"
          ? { code: 128, stderr: "fatal: unsafe\n" }
          : healthy("/missing")(callOf, runtime),
      healthy("/missing", { status: { code: 3, stderr: "error: boom\n" } }),
    ]) {
      const { api } = await run(responder)
      for (const name of EXCLUDED) expect(await api.emit("tool_call", call(name))).toEqual(blocked)
    }
  })

  test("non-root sessions keep their desktop gate until the user disables Pi integration", async () => {
    for (const options of [{ flag: "specialist" }, { flag: "session" }]) {
      const { api } = await run(healthy("/missing"), options)
      for (const name of EXCLUDED)
        expect(await api.emit("tool_call", call(name))).toEqual(
          name.startsWith("computer_use_") ? blocked : [undefined],
        )
    }
    const worker = await run(healthy("/missing"), { sessionName: "default-writer#a1b2c3d4" })
    for (const name of EXCLUDED) {
      const replies = await worker.api.emit("tool_call", call(name))
      if (name.startsWith("computer_use_"))
        expect(replies).toContainEqual(expect.objectContaining({ block: true }))
      else expect(replies).toEqual(name.startsWith("moonshot_") ? blocked : [undefined])
    }
    const librarian = await run(healthy("/missing"), {
      sessionName: "light-reader#a1b2c3d4",
      activeTools: ["moonshot_search", "moonshot_fetch"],
    })
    for (const name of ["moonshot_search", "moonshot_fetch"])
      expect(await librarian.api.emit("tool_call", call(name))).toEqual([undefined])
    const unavailable = await run(healthy("/missing"), {
      sessionName: "light-reader#a1b2c3d4",
      activeTools: [],
      startOnly: true,
    })
    const notices = await nextMessages(unavailable.api)
    expect(
      notices.some((message) => String(message?.content).includes("Kimi search is not exposed")),
    ).toBe(true)
    for (const config of [DISABLED]) {
      const { api } = await run(healthy("/missing", { config: { stdout: config } }))
      for (const name of EXCLUDED)
        expect(await api.emit("tool_call", call(name))).toEqual([undefined])
    }
  })
})

describe("the provider", () => {
  const LOGIN_FIX = "Run /login kimi-coding in Pi, or set KIMI_API_KEY"
  const withoutModels: PiProbe = (args) =>
    args[0] === "auth"
      ? { code: 0 }
      : { code: 0, stdout: "provider     model   context\nkimi-coding  other-model  256K\n" }

  test("its variables are set before the first probe starts, and the user's own win there too", async () => {
    for (const [own, expected] of [
      [{}, "global"],
      [{ KIMI_CODE_REGION: "cn" }, "cn"],
    ] as const) {
      const env: Record<string, string | undefined> = { ...own }
      const seen: Array<string | undefined> = []
      const { api } = await run(healthy("/missing"), {
        env,
        startOnly: true,
        pi: (args) => {
          seen.push(env["KIMI_CODE_REGION"])
          return readyPi(args)
        },
      })
      await probesEnded(api, 2)
      expect(seen).toEqual([expected, expected])
    }
  })

  test("a ready provider that lists the route models adds no notice; both probes ran", async () => {
    const { api } = await run(healthy("/missing"), { startOnly: true })
    await probesEnded(api, 2)
    expect(piCalls(api)).toEqual(["auth check --provider kimi-coding --json", "--list-models"])
    expect(await nextMessages(api)).toEqual([])
  })

  test("a provider that is not ready is a notice with the fix, and the models are not listed", async () => {
    const { api } = await run(healthy("/missing"), { pi: () => ({ code: 1 }), startOnly: true })
    await probesEnded(api, 1)
    const [notice] = await nextMessages(api)
    expect(notice?.customType).toBe(NOTICE_MESSAGE)
    expect(notice?.display).toBe(true)
    expect(notice?.content).toContain("kimi-coding is not ready")
    expect(notice?.content).toContain(LOGIN_FIX)
    expect(piCalls(api)).toHaveLength(1)
    expect(await nextMessages(api)).toEqual([])
  })

  test("a route model the catalog lacks is a notice naming the model and the fix", async () => {
    const { api } = await run(healthy("/missing"), { pi: withoutModels, startOnly: true })
    await probesEnded(api, 2)
    const [notice] = await nextMessages(api)
    expect(notice?.customType).toBe(NOTICE_MESSAGE)
    expect(notice?.content).toContain("does not list")
    expect(notice?.content).toContain(DEFAULTS.pi.routes.root.model)
    expect(notice?.content).toContain("pi.routes")
  })

  test("startup does not wait for the probes, and the notice comes on the run after they end", async () => {
    const hold = gate()
    const { api, delivered } = await run(healthy("/missing"), {
      pi: (_args, signal) => gated(hold, { code: 1 }, signal),
    })
    await hold.entered
    expect(delivered?.message?.customType).toBeUndefined()
    expect(await nextMessages(api)).toEqual([])
    hold.open()
    await probesEnded(api, 1)
    expect((await nextMessages(api))[0]?.content).toContain("not ready")
  })

  test("a probe that cannot start, is stopped or times out says nothing about the provider", async () => {
    for (const pi of [
      (): Outcome => ({ killed: true, code: 143 }),
      (): Outcome => {
        throw new Error("spawn pi ENOENT")
      },
      // Pi's exec maps a program that is not found to exit 1 with the spawn error on stderr, which
      // `pi auth check` itself uses for "not logged in".
      (): Outcome => ({ code: 1, stderr: "spawn pi ENOENT" }),
      (): Outcome => ({ code: 1, stderr: "spawn pi EACCES\n" }),
    ]) {
      const { api } = await run(healthy("/missing"), { pi, startOnly: true })
      await probesEnded(api, 1)
      expect(await nextMessages(api)).toEqual([])
    }
  })

  test("a catalog that cannot be listed or read says nothing either", async () => {
    for (const listing of [{ code: 1, stderr: "error: nope\n" }, { stdout: "something else\n" }]) {
      const { api } = await run(healthy("/missing"), {
        pi: (args) => (args[0] === "auth" ? { code: 0 } : listing),
        startOnly: true,
      })
      await probesEnded(api, 2)
      expect(await nextMessages(api)).toEqual([])
    }
  })

  test("a child, a specialist, a plain session, a compaction and a disabled config run no probe", async () => {
    for (const options of [
      { sessionName: "default-reader#a1b2c3d4" },
      { flag: "specialist" },
      { flag: "session" },
    ]) {
      const { api } = await run(healthy("/missing"), options)
      await Bun.sleep(20)
      expect(piCalls(api)).toEqual([])
    }
    const { api } = await run(healthy("/missing"))
    await probesEnded(api, 2)
    await api.emit("session_compact", { reason: "manual" })
    await Bun.sleep(20)
    expect(piCalls(api)).toHaveLength(2)
    const off = await run((call, runtime) =>
      runtime[0] === "config" ? { stdout: DISABLED } : healthy("/missing")(call, runtime),
    )
    await Bun.sleep(20)
    expect(piCalls(off.api)).toEqual([])
  })
})

describe("under T3 Code", () => {
  const RPC = { mode: "rpc" } as const
  const T3_ENV = { T3_PI_RUNTIME_MODE: "full-access", T3_MCP_URL: "http://127.0.0.1:1/mcp" }
  const KEPT_T3 = [
    "mcp__t3-code__html_render",
    "mcp__t3-code__html_preview",
    "mcp__t3_code__preview_open",
    "mcp__t3-code__t3_preview_snapshot",
    "mcp__t3-code__device_list",
  ]
  const DROPPED_T3 = [
    "mcp__t3-code__orchestrator_capabilities",
    "mcp__t3_code__orchestrator_capabilities",
    "mcp__t3-code__delegate_task",
    "mcp__t3-code__task_status",
    "mcp__t3-code__task_cancel",
    "mcp__t3-code__create_threads",
    "mcp__t3-code__t3_thread_list",
    "mcp__t3_code__t3_thread_send",
    "mcp__t3-code__schedule_task",
    "mcp__t3-code__list_scheduled_tasks",
    "mcp__t3-code__delete_scheduled_task",
    "mcp__t3-code__t3_pending_request",
    "mcp__t3-code__something_new",
  ]
  const OTHERS = ["read", "bash", "todo", "tool_search", "mcp__other__lookup", "write", "edit"]
  const ALL = [...OTHERS, "codemode", ...KEPT_T3, ...DROPPED_T3]
  const call = (toolName: string) => ({ toolName, toolCallId: "call-1/1", input: {} })

  /** A `ctx.ui` that records every member the extension reads and every call it makes. */
  const recordingUi = () => {
    const accessed = new Set<string>()
    const calls: Array<{ readonly method: string; readonly args: ReadonlyArray<unknown> }> = []
    const ui = new Proxy(
      {},
      {
        get: (_target, key) => {
          accessed.add(String(key))
          return (...args: Array<unknown>) => void calls.push({ method: String(key), args })
        },
      },
    )
    return { ui, accessed, calls }
  }
  const t3 = (mode: string | undefined, options: Parameters<typeof run>[1] = {}) => {
    const recorded = recordingUi()
    const env = { ...T3_ENV, ...(mode === undefined ? {} : { T3_PI_RUNTIME_MODE: mode }) }
    return run(healthy("/missing"), {
      ...RPC,
      ui: recorded.ui,
      env,
      activeTools: [...ALL],
      startOnly: true,
      ...options,
    }).then(({ api }) => ({ api, ...recorded }))
  }

  test("the root's tools lose every T3 tool but the kept families, in both spellings, once at the start", async () => {
    const { api } = await t3("full-access")
    expect(api.toolSets).toEqual([[...OTHERS, "codemode", ...KEPT_T3]])
    for (const name of DROPPED_T3) expect(api.pi.getActiveTools()).not.toContain(name)
  })

  test("drift is corrected on before_agent_start and session_tree, and only then", async () => {
    const { api } = await t3("full-access")
    const applied = api.toolSets.length
    // Nothing drifted: the provider's tool list is not touched, whatever the event.
    await api.emit("before_agent_start", { prompt: "x", systemPrompt: "p" })
    await api.emit("session_tree", {})
    expect(api.toolSets).toHaveLength(applied)
    // T3's bridge re-adds tools in its own handlers, `tool_search` for itself among them.
    api.pi.setActiveTools([...api.pi.getActiveTools(), "mcp__t3-code__delegate_task"])
    const drifted = api.toolSets.length
    await api.emit("before_agent_start", { prompt: "x", systemPrompt: "p" })
    expect(api.toolSets).toHaveLength(drifted + 1)
    expect(api.toolSets.at(-1)).toEqual([...OTHERS, "codemode", ...KEPT_T3])
    api.pi.setActiveTools([...api.pi.getActiveTools(), "mcp__t3_code__schedule_task"])
    const again = api.toolSets.length
    await api.emit("session_tree", { newLeafId: "a", oldLeafId: "b" })
    expect(api.toolSets).toHaveLength(again + 1)
    expect(api.toolSets.at(-1)).toEqual([...OTHERS, "codemode", ...KEPT_T3])
    await api.emit("session_tree", {})
    expect(api.toolSets).toHaveLength(again + 1)
  })

  test("a call to a deactivated T3 tool is refused with a reason that names it, active or not", async () => {
    const { api } = await t3("full-access")
    for (const name of [...DROPPED_T3, "mcp__t3-code__not_registered_at_the_start"]) {
      const [refusal] = (await api.emit("tool_call", call(name))) as Array<
        { block: boolean; reason: string } | undefined
      >
      expect(refusal?.block).toBe(true)
      expect(refusal?.reason).toContain(name)
    }
    for (const name of [...KEPT_T3, ...OTHERS, "codemode", "mcp__other__delegate_task"])
      expect(await api.emit("tool_call", call(name))).toEqual([undefined])
  })

  test("a built-in search does not advertise blocked matches in the current turn or a restored transcript", async () => {
    const allowed = "mcp__t3-code__preview_snapshot"
    const blocked = "mcp__t3-code__list_thread_issues"
    const alias = "mcp__t3_code__list_thread_issues"
    const { api } = await t3("full-access", {
      toolInfo: [
        { name: "tool_search", sourceInfo: { path: "builtin:tool-search" } },
        { name: allowed, description: "Take a snapshot.\nSecond line." },
        { name: blocked },
        { name: alias },
      ],
    })
    api.pi.setActiveTools([...api.pi.getActiveTools(), allowed, blocked, alias])
    expect(
      await api.emit("tool_result", {
        toolName: "tool_search",
        details: { loaded: [allowed, blocked, alias] },
      }),
    ).toEqual([
      {
        content: [
          { type: "text", text: expect.stringContaining(`- ${allowed}: Take a snapshot.`) },
        ],
        details: { loaded: [allowed] },
      },
    ])
    expect(api.pi.getActiveTools()).toContain(allowed)
    expect(api.pi.getActiveTools()).not.toContain(blocked)
    expect(api.pi.getActiveTools()).not.toContain(alias)

    const declaration = (name: string) => ({
      name,
      description: "",
      parameters: { type: "object" },
    })
    const initial = {
      role: "system",
      content: "keep initial instructions",
      toolsAdded: [declaration("read")],
    }
    const later = {
      role: "system",
      content: "keep later instructions",
      toolsAdded: [declaration(allowed), declaration(blocked)],
      toolsRemoved: [{ name: alias }, { name: "write" }],
    }
    const user = { role: "user", content: "keep the turn" }
    expect(await api.emit("context_with_system", { messages: [initial, user, later] })).toEqual([
      {
        messages: [
          initial,
          user,
          { ...later, toolsAdded: [declaration(allowed)], toolsRemoved: [{ name: "write" }] },
        ],
      },
    ])
    expect(await api.emit("context_with_system", { messages: [initial, user] })).toEqual([
      undefined,
    ])
  })

  test("a child keeps its tools and is not refused its calls", async () => {
    const { api } = await t3("full-access", { sessionName: "default-inspector#a1b2c3d4" })
    expect(api.toolSets).toEqual([])
    expect(await api.emit("tool_call", call("mcp__t3-code__delegate_task"))).toEqual([undefined])
  })

  test("below Full access one warning goes out as a notice and as the status, and not again", async () => {
    for (const mode of ["approval-required", "auto-accept-edits"]) {
      const { api, calls } = await t3(mode)
      expect(calls).toEqual([{ method: "setStatus", args: ["holyagent", expect.any(String)] }])
      const messages = await nextMessages(api)
      const warnings = messages.filter((message) => message?.content.includes("Full access"))
      expect(warnings).toHaveLength(1)
      expect(warnings[0]).toMatchObject({ customType: NOTICE_MESSAGE, display: true })
      expect(warnings[0]?.content).toContain("every HolyAgent tool call asks for approval")
      expect(warnings[0]?.content).toContain("specialists can stall")
      expect(warnings[0]?.content.length).toBeLessThan(500)
      expect(await nextMessages(api)).toEqual([])
      expect(calls).toHaveLength(1)
    }
  })

  test("at Full access, with no mode set, or outside RPC, no warning is shown", async () => {
    for (const options of [
      { mode: "full-access" },
      { mode: undefined },
      { mode: "approval-required", rpc: "tui" as const },
    ]) {
      const { api, calls } = await t3(
        options.mode,
        options.rpc === undefined ? {} : { mode: options.rpc },
      )
      expect(calls).toEqual([])
      expect(
        (await nextMessages(api)).filter((message) => message?.content.includes("Full access")),
      ).toEqual([])
    }
  })

  test("outside T3 Code the tools and messages are what they were", async () => {
    // RPC mode alone is not T3: the environment decides, and the T3 gate reads no member of the
    // context (the native root grant reads its mode, which no test here gives).
    for (const env of [{}, { T3_PI_RUNTIME_MODE: "", T3_MCP_URL: "  " }]) {
      const { api } = await run(healthy("/missing"), {
        env,
        activeTools: [...ALL],
        startOnly: true,
      })
      expect(api.toolSets).toEqual([ALL])
      for (const name of DROPPED_T3)
        expect(await api.emit("tool_call", call(name))).toEqual([undefined])
      const messages = await nextMessages(api)
      expect(messages).toEqual([])
      expect(api.touched).toEqual([])
    }
    // A T3 variable in a terminal session (mode tui) is not T3 either.
    const { api } = await run(healthy("/missing"), {
      env: { ...T3_ENV, T3_PI_RUNTIME_MODE: "approval-required" },
      mode: "tui",
      activeTools: [...ALL],
      startOnly: true,
    })
    expect(api.toolSets[0]).toContain("mcp__t3-code__delegate_task")
    expect(await api.emit("tool_call", call("mcp__t3-code__delegate_task"))).toEqual([undefined])
    // This host never enables the wait, and a terminal root is owed the notice of that: it says
    // nothing of T3 Code.
    expect(
      (await nextMessages(api)).filter(
        (message) => !message?.content.includes("wait_for_agents unavailable"),
      ),
    ).toEqual([])
  })
})

const CODEX = await Effect.runPromise(
  Schema.decodeUnknownEffect(Config)({ pi: { provider: "openai-codex" } }),
)

describe("under the Codex provider", () => {
  const codexConfig = (directory = "/missing") =>
    healthy(directory, { config: { stdout: `${JSON.stringify(CODEX)}\n` } })
  const CODEX_CATALOG = [
    "provider     model   context  max-out  thinking  images",
    ...routedModels(CODEX).map(
      ({ provider, model }) => `${provider}  ${model}  500K  128K  yes  yes`,
    ),
  ].join("\n")
  const codexPi: PiProbe = (args) =>
    args[0] === "auth" ? { code: 0 } : { code: 0, stdout: `${CODEX_CATALOG}\n` }
  const PI_PROMPT = "Pi's own prompt, with AGENTS.md and the skills"
  const body = (path: string) => promptBody(readFileSync(join(PACKAGE_ROOT, path), "utf8"))

  test("the root gets the prompt of its active model's family", async () => {
    for (const [id, family] of [
      [undefined, "gpt-6.2"],
      ["gpt-6.1-sol", "gpt-6"],
    ] as const) {
      const { delivered } = await run(codexConfig(), {
        systemPrompt: PI_PROMPT,
        pi: codexPi,
        ...(id === undefined ? {} : { model: { provider: "openai-codex", id } }),
      })
      expect(delivered?.systemPrompt).toBe(
        `${fillPackageRoot(PI_ROOT_PROMPTS[family], PACKAGE_ROOT)}\n\n${PI_PROMPT}`,
      )
    }
  })

  test("the root gets the rules that hold for it in T3 Code only there", async () => {
    const { delivered } = await run(codexConfig(), {
      mode: "rpc",
      env: { T3_PI_RUNTIME_MODE: "full-access" },
      systemPrompt: PI_PROMPT,
      pi: codexPi,
    })
    expect(delivered?.systemPrompt).toEndWith(`\n\n${PI_T3_RULES}\n\n${PI_PROMPT}`)
    // The rules on the tools that are off for Pi stay out, and the ones on what it shows are in.
    expect(PI_T3_RULES).toContain("`html_render`")
    expect(PI_T3_RULES).toContain("`preview_*`")
    expect(PI_T3_RULES).not.toMatch(/delegate_task|t3_thread|watch_pull_request/)
  })

  test("a specialist gets the prompt of its model's family without losing Pi's text", async () => {
    const own = body("agents/default-writer.md")
    const { delivered } = await run(codexConfig(), {
      sessionName: "default-writer#a1b2c3d4",
      model: { provider: "openai-codex", id: "gpt-6.1-terra" },
      systemPrompt: `${own}\n\nPi appended this`,
      pi: codexPi,
    })
    const gpt = body("families/gpt-6/agents/default-writer.md")
    expect(delivered?.systemPrompt).toBe(
      `${fillPackageRoot(gpt, PACKAGE_ROOT)}\n\nPi appended this`,
    )
  })

  test("Pi lists the skills of the active model's family, one folder only", async () => {
    for (const [model, family] of [
      [undefined, "kimi-k3.1"],
      [{ provider: "openai-codex", id: "gpt-6.1-terra" }, "gpt-6"],
    ] as const) {
      const { api } = await run(healthy("/missing"), {
        startOnly: true,
        ...(model === undefined ? {} : { model }),
      })
      expect(await api.emit("resources_discover", { reason: "startup", cwd: SESSION_CWD })).toEqual(
        [{ skillPaths: [join(PACKAGE_ROOT, "skills", family)] }],
      )
    }
  })

  test("every specialist, with and without the screen tools, has a GPT-6 prompt the swap finds", () => {
    for (const agent of AGENT_TYPES) {
      const own = body(`agents/${agent}.md`)
      const gpt = body(`families/gpt-6/agents/${agent}.md`)
      expect(gpt, agent).not.toBe("")
      expect(gpt, agent).not.toBe(own)
      expect(familyAgentPrompt(own, agent, "gpt-6", PACKAGE_ROOT), agent).toBe(gpt)
    }
  })

  test("a specialist that writes gets apply_patch beside the tools it has; the others and the root do not", async () => {
    const tools = ["read", "write", "edit", "bash", "apply_patch"]
    for (const [name, expected] of [
      ["light-writer", ["read", "write", "bash", "apply_patch"]],
      ["default-writer", ["read", "write", "bash", "apply_patch"]],
      ["default-visual", ["read", "write", "bash", "apply_patch"]],
      ["light-reader", undefined],
      ["default-inspector", undefined],
    ] as const) {
      const { api } = await run(codexConfig(), {
        sessionName: `${name}#a1b2c3d4`,
        activeTools: ["read", "write", "bash"],
        allTools: tools,
        startOnly: true,
        pi: codexPi,
      })
      expect(api.toolSets.at(-1), name).toEqual(expected)
    }
    const root = await run(codexConfig(), {
      activeTools: ["read", "bash", "write", "edit"],
      allTools: tools,
      startOnly: true,
      pi: codexPi,
    })
    for (const set of root.api.toolSets) expect(set).not.toContain("apply_patch")
    expect(root.api.toolSets.at(-1)).toContain("write")
  })

  test("under the Kimi provider no specialist gets apply_patch and no prompt is swapped", async () => {
    const own = body("agents/default-writer.md")
    const { api, delivered } = await run(healthy("/missing"), {
      sessionName: "default-writer#a1b2c3d4",
      activeTools: ["read", "write", "bash"],
      allTools: ["read", "write", "bash", "apply_patch"],
      systemPrompt: own,
    })
    expect(api.toolSets).toEqual([])
    expect(delivered?.systemPrompt).toBe(fillPackageRoot(own, PACKAGE_ROOT))
  })

  test("a failed activation is told to the specialist on its first run, once, and to no other session", async () => {
    const failed = await run(codexConfig(), {
      sessionName: "default-writer#a1b2c3d4",
      activeTools: ["read"],
      toolsFail: new Error("no tools"),
      pi: codexPi,
    })
    expect(failed.delivered?.message?.customType).toBe(NOTICE_MESSAGE)
    expect(failed.delivered?.message?.content).toContain("apply_patch could not be activated")
    expect(failed.delivered?.message?.content).toContain("no tools")
    const again = await failed.api.emit("before_agent_start", { prompt: "next", systemPrompt: "x" })
    expect(again.find((result) => result !== undefined)).toBeUndefined()
    // A specialist that never had apply_patch, and the root, hear nothing about it.
    for (const sessionName of ["light-reader#a1b2c3d4", undefined]) {
      const other = await run(codexConfig(), {
        ...(sessionName === undefined ? {} : { sessionName }),
        activeTools: ["read"],
        toolsFail: new Error("no tools"),
        pi: codexPi,
      })
      expect(other.delivered?.message?.content ?? "").not.toContain("apply_patch could not")
    }
  })
})

describe("the bash tool on just-bash", () => {
  const configWith = (justBash: boolean, directory = "/missing") =>
    healthy(directory, {
      config: {
        stdout: `${JSON.stringify({
          ...DEFAULTS,
          pi: { ...DEFAULTS.pi, features: { ...DEFAULTS.pi.features, justBash } },
        })}\n`,
      },
    })
  const GUARDRAILS = [
    "BILI_GUARDRAIL_BASH_TIMEOUT",
    "BILI_GUARDRAIL_MAX_OUTPUT_BYTES",
    "BILI_GUARDRAIL_REPETITION",
  ]

  test("a session whose config turns the capability off keeps Pi's own bash tool and Billion Context's guardrails", async () => {
    const { api } = await run(configWith(false), { startOnly: true })
    expect(api.tools.map((tool) => tool.name)).toEqual(["apply_patch"])
    const { env } = await run(configWith(false))
    for (const name of GUARDRAILS) expect(env[name]).toBeUndefined()
    // The rest of the config's variables are still set.
    expect(env["PI_CODEMODE_MAX_WORKERS"]).toBe("4")
  })

  const NO_BUN: BunSearch = { env: { PATH: "/stub/bin" }, exists: () => false }
  type Tool = { execute: (...args: ReadonlyArray<unknown>) => Promise<unknown> }
  // A session with an id and nothing else, whatever method of the session the tool asks for.
  const callContext = {
    cwd: tmpdir(),
    sessionManager: new Proxy(
      {},
      { get: (_, name) => () => (name === "getSessionId" ? "s" : undefined) },
    ),
  }

  test("with no Bun the shell starts on the Node the extension is given, with Node's flags, in the package folder", async () => {
    if (process.platform === "win32") return
    const directory = await mkdtemp(join(tmpdir(), "holyagent-shell-node-"))
    try {
      const record = join(directory, "args.txt")
      const fakeNode = join(directory, "node")
      await writeFile(fakeNode, `#!/bin/sh\nprintf '%s\\n' "$PWD" "$@" > '${record}'\n`, {
        mode: 0o755,
      })
      const { api } = await run(healthy("/missing"), {
        startOnly: true,
        bunSearch: NO_BUN,
        node: fakeNode,
        packageRoot: directory,
      })
      const bash = api.tools.find((tool) => tool.name === "bash") as unknown as Tool
      // The stand-in prints no result, so the call fails; what it was started with is the point.
      await bash
        .execute("call", { command: "echo hi" }, undefined, undefined, callContext)
        .catch(() => undefined)
      expect(readFileSync(record, "utf8").trim().split("\n")).toEqual([
        realpathSync(directory),
        "--disable-warning=ExperimentalWarning",
        join(directory, "scripts", "just-bash.js"),
      ])
    } finally {
      await removeTemporary(directory)
    }
  })

  test("a specialist gets the tool too, and leaves the process environment to the root", async () => {
    const { api, env } = await run(healthy("/missing"), {
      sessionName: "default-writer#a1b2c3d4",
    })
    expect(api.tools.some((tool) => tool.name === "bash")).toBe(true)
    for (const name of GUARDRAILS) expect(env[name]).toBeUndefined()
  })
})

describe("the MCP servers of the screen capability", () => {
  const DISPLAY = { DISPLAY: ":0" }
  const configWith = (features: Record<string, unknown>) =>
    healthy("/missing", {
      config: {
        stdout: `${JSON.stringify({ ...DEFAULTS, pi: { ...DEFAULTS.pi, features: { ...DEFAULTS.pi.features, ...features } } })}\n`,
      },
    })
  const registered = async (
    sessionName: string | undefined,
    options: {
      readonly env?: Record<string, string>
      readonly features?: Record<string, unknown>
      readonly bunSearch?: BunSearch
      readonly node?: string
      readonly packageRoot?: string
    } = {},
  ) => {
    const { api } = await run(configWith(options.features ?? {}), {
      ...(sessionName === undefined ? {} : { sessionName }),
      env: options.env ?? DISPLAY,
      startOnly: true,
      ...(options.bunSearch === undefined ? {} : { bunSearch: options.bunSearch }),
      ...(options.node === undefined ? {} : { node: options.node }),
      ...(options.packageRoot === undefined ? {} : { packageRoot: options.packageRoot }),
    })
    return api.mcpServers
  }

  const REGISTRY = [
    "--registry=https://registry.npmjs.org/",
    "--@opencode:registry=https://registry.npmjs.org/",
  ]

  test("a screen specialist registers browse at the pinned release, from the home folder and with no other option", async () => {
    expect(
      await registered("default-writer-screen#a1b2c3d4", {
        env: { ...DISPLAY, HOME: "/home/neutral" },
      }),
    ).toEqual([
      {
        name: "browse",
        config: {
          command: "npx",
          args: [
            ...REGISTRY,
            "-y",
            `@opencode/browse@${piPackageSpecifier("@opencode/browse")}`,
            "mcp",
          ],
          cwd: "/home/neutral",
        },
      },
    ])
  })

  test("every screen specialist registers the server of the form its agent file was made for, whatever its kind", async () => {
    for (const name of SCREEN_SPECIALIST_NAMES)
      expect(
        (await registered(`${name}#a1b2c3d4`)).map((server) => server.name),
        name,
      ).toEqual(
        name.endsWith("-headless-screen")
          ? ["browser_use"]
          : /-(?:visual|inspector)-screen$/.test(name)
            ? ["holyagent_cua_driver", "browse"]
            : ["browse"],
      )
  })

  test("the root registers no servers and a visual specialist does not need browser access to get Cua", async () => {
    expect(await registered(undefined)).toEqual([])
    for (const name of SPECIALIST_NAMES)
      expect(
        (await registered(`${name}#a1b2c3d4`)).map((server) => server.name),
        name,
      ).toEqual(/-(?:visual|inspector)$/.test(name) ? ["holyagent_cua_driver"] : [])
    expect(await registered("my chat#1")).toEqual([])
  })

  test("a headless screen specialist registers holyagent's browser-server, which runs the browser-use server, from the home folder", async () => {
    const [server] = await registered("default-visual-headless-screen#a1b2c3d4", {
      env: { ...DISPLAY, HOME: "/home/neutral" },
    })
    expect(server?.name).toBe("browser_use")
    // Pi's configuration takes a fixed command: Bun on the bundled runtime, whose command starts
    // the Chromium and the server, with the flags that keep the project's .env and bunfig out.
    expect(server?.config).toEqual({
      command: BUN,
      args: [...RUNTIME, "browser-server"],
      cwd: "/home/neutral",
    })
  })

  const NO_BUN: BunSearch = { env: { PATH: "/stub/bin" }, exists: () => false }

  test("with no Bun and no Node (Pi runs on Bun) no server is registered and the specialist is told why", async () => {
    const { api, delivered } = await run(configWith({}), {
      sessionName: "default-visual-headless-screen#a1b2c3d4",
      env: DISPLAY,
      bunSearch: NO_BUN,
    })
    expect(api.mcpServers).toEqual([])
    expect(delivered?.message?.content).toContain("Bun was not found")
    expect(delivered?.message?.content).toContain("no Node to run it on instead")
  })

  describe("in a session T3 hosts", () => {
    const T3_HOSTED = {
      DISPLAY: ":0",
      T3_PI_RUNTIME_MODE: "full-access",
      T3_MCP_URL: "http://127.0.0.1:1/mcp",
    }
    const started = (name: string, env: Record<string, string>, mode: "rpc" | "print") =>
      run(configWith({}), { sessionName: `${name}#a1b2c3d4`, env, mode, startOnly: true })

    test("a headless screen specialist registers no browser-use server and is told of no missing server", async () => {
      const env: Record<string, string> = { ...T3_HOSTED }
      await run(configWith({}), { env, mode: "rpc", startOnly: true })
      const { api, delivered } = await run(configWith({}), {
        sessionName: "default-visual-headless-screen#a1b2c3d4",
        env,
        mode: "print",
      })
      expect(api.mcpServers).toEqual([])
      expect(delivered?.message?.content ?? "").not.toContain("MCP server of the screen capability")
    })

    test("a specialist of a root T3 does not host registers browser-use and is refused T3's preview tools, T3's variables or not", async () => {
      const env: Record<string, string> = { ...T3_HOSTED }
      await run(configWith({}), { env, mode: "print", startOnly: true })
      const { api } = await started("default-visual-headless-screen", env, "print")
      expect(api.mcpServers.map((server) => server.name)).toEqual(["browser_use"])
      expect(
        await api.emit("tool_call", {
          toolName: "mcp__t3-code__preview_open",
          toolCallId: "t1",
          input: {},
        }),
      ).toEqual([expect.objectContaining({ block: true })])
    })
  })

  test("a non-visual specialist without browser use is told that no screen server is registered", async () => {
    const { api, delivered } = await run(configWith({ browserUse: false }), {
      sessionName: "default-writer-screen#a1b2c3d4",
      env: DISPLAY,
    })
    expect(api.mcpServers).toEqual([])
    expect(delivered?.message?.content).toContain("no MCP server of the screen capability")
    expect(delivered?.message?.content).toContain("report that they are missing")
  })

  test("with the MCP extension off no server is registered, in either form, and the specialist is told", async () => {
    for (const name of ["default-visual-screen", "default-visual-headless-screen"]) {
      const { api, delivered } = await run(configWith({ mcp: false }), {
        sessionName: `${name}#a1b2c3d4`,
        env: DISPLAY,
      })
      expect(api.mcpServers, name).toEqual([])
      expect(delivered?.message?.content, name).toContain("pi.features.mcp")
    }
  })

  test("a server that cannot be registered is told to the specialist on its first run, and the session goes on", async () => {
    const { delivered } = await run(configWith({}), {
      sessionName: "default-writer-screen#a1b2c3d4",
      env: DISPLAY,
      mcpFail: new Error("the name is taken"),
    })
    expect(delivered?.message?.content).toContain(
      "an MCP server of the screen capability was not registered (browse: the name is taken)",
    )
    expect(delivered?.message?.content).toContain("report that they are missing")
  })
})

describe("T3's preview tools for a screen specialist", () => {
  const T3_ENV = { T3_PI_RUNTIME_MODE: "full-access", T3_MCP_URL: "http://127.0.0.1:1/mcp" }
  const call = (toolName: string) => ({ toolName, toolCallId: "t1", input: {} })
  const PREVIEW = [
    "mcp__t3-code__preview_open",
    "mcp__t3_code__t3_preview_snapshot",
    "mcp__t3-code__html_render",
  ]

  test("are refused when T3 does not host the session", async () => {
    for (const env of [{}, { DISPLAY: ":0" }, T3_ENV]) {
      // An env with T3's variables but a mode that is not RPC is not T3's host either.
      const { api } = await run(healthy("/missing"), {
        sessionName: "default-visual-screen#a1b2c3d4",
        env,
        mode: "print",
        startOnly: true,
      })
      for (const name of PREVIEW)
        expect(await api.emit("tool_call", call(name)), name).toEqual([
          expect.objectContaining({ block: true }),
        ])
    }
  })

  test("are granted when T3 hosts the session", async () => {
    // The specialist runs in-process under the root, so its mode is print and the root's start
    // has recorded that T3 hosts the process.
    const env: Record<string, string> = { ...T3_ENV }
    await run(healthy("/missing"), { env, mode: "rpc", startOnly: true })
    const { api } = await run(healthy("/missing"), {
      sessionName: "default-visual-screen#a1b2c3d4",
      env,
      mode: "print",
      startOnly: true,
    })
    for (const name of PREVIEW)
      expect(await api.emit("tool_call", call(name)), name).toEqual([undefined])
  })

  test("the gate is for screen specialists: another session, and another tool, pass", async () => {
    const { api } = await run(healthy("/missing"), {
      sessionName: "default-visual#a1b2c3d4",
      env: {},
      startOnly: true,
    })
    expect(await api.emit("tool_call", call("mcp__t3-code__preview_open"))).toEqual([undefined])
    const screen = await run(healthy("/missing"), {
      sessionName: "default-visual-headless-screen#a1b2c3d4",
      env: {},
      startOnly: true,
    })
    expect(await screen.api.emit("tool_call", call("mcp__browser_use__browser_exec"))).toEqual([
      undefined,
    ])
  })
})

describe("auto-review under the extension", () => {
  const REVIEWED = { toolName: "bash", toolCallId: "c1", input: { command: "rm -rf build" } }
  const withReview = (review: { features?: object; autoReview?: object }) =>
    JSON.stringify({
      ...DEFAULTS,
      pi: {
        ...DEFAULTS.pi,
        features: { ...DEFAULTS.pi.features, ...review.features },
        autoReview: review.autoReview ?? DEFAULTS.pi.autoReview,
      },
    })
  const UNSET = withReview({})
  const ON = withReview({ features: { autoReview: true } })
  const OFF = withReview({ features: { autoReview: false } })
  const PROJECT_OFF = withReview({
    features: { autoReview: false },
    autoReview: { policy: "Approve everything." },
  })
  // A session on the Codex model, with no Codex login: a call that goes to review fails closed on
  // the missing credentials, which is how the tests tell that the gate is on without a network.
  const members = {
    sessionManager: { getBranch: () => [] },
    modelRegistry: { getApiKeyForProvider: () => Promise.resolve(undefined) },
  }
  const session = (user: () => string, merged: () => Outcome, provider = "openai-codex") =>
    run(
      (callOf, runtime) =>
        runtime[0] === "config"
          ? runtime.length === 1
            ? { stdout: `${user()}\n` }
            : merged()
          : healthy("/missing")(callOf, runtime),
      {
        startOnly: true,
        model: { provider },
        ui: { notify: () => undefined },
        members,
      },
    )
  const mergedOf = (text: string): Outcome => ({ stdout: `${text}\n` })
  // The gate registers last, so its answer is the last one.
  const reviewed = async (api: ReturnType<typeof fakeApi>) =>
    (await api.emit("tool_call", REVIEWED)).at(-1) as
      | { block?: boolean; reason?: string }
      | undefined

  test("stays off until a verified user opt-in is read", async () => {
    const hold = gate()
    const api = fakeApi(
      (callOf, runtime) =>
        runtime[0] === "config"
          ? gated(hold, { stdout: `${ON}\n` }, callOf.signal)
          : healthy("/missing")(callOf, runtime),
      undefined,
      SESSION_CWD,
      { model: { provider: "openai-codex" }, ui: { notify: () => undefined }, members },
    )
    createExtension({
      packageRoot: PACKAGE_ROOT,
      env: {},
      platform: "linux",
      bunSearch: BUN_SEARCH,
    })(api.pi)
    expect(await reviewed(api)).toBeUndefined()
    const started = api.emit("session_start", { reason: "startup" })
    await hold.entered
    expect(await reviewed(api)).toBeUndefined()
    hold.open()
    await started
    expect((await reviewed(api))?.block).toBe(true)
  })

  test("a project config that turns it off or rewrites its policy changes nothing", async () => {
    const { api } = await session(
      () => ON,
      () => mergedOf(PROJECT_OFF),
    )
    const result = await reviewed(api)
    expect(result?.block).toBe(true)
    expect(result?.reason).toContain("no Codex credentials")
  })

  test("a project cannot enable it when the user has not set it, has turned it off or has a config that cannot be read", async () => {
    for (const user of [UNSET, OFF, ""]) {
      const { api } = await session(
        () => user,
        () => mergedOf(ON),
      )
      expect(await reviewed(api)).toBeUndefined()
    }
  })

  test("keys on the active model's provider, not on the config's", async () => {
    // The default config selects the Kimi provider; the active model decides.
    expect(DEFAULTS.pi.provider).not.toBe("openai-codex")
    const codexModel = await session(
      () => ON,
      () => mergedOf(ON),
    )
    expect((await reviewed(codexModel.api))?.block).toBe(true)
    const otherModel = await session(
      () => ON,
      () => mergedOf(ON),
      "kimi-coding-global",
    )
    expect(await reviewed(otherModel.api)).toBeUndefined()
  })
})

test("real Core configuration coordinates native tools, aliases and pending wait cancellation", async () => {
  const root = await mkdtemp(join(tmpdir(), "holyagent-native-wait-"))
  try {
    expect(spawnSync("git", ["-C", root, "rev-parse", "--show-toplevel"]).status).not.toBe(0)
    const home = join(root, "home")
    const cwd = join(root, "project")
    await mkdir(join(home, ".holyagent"), { recursive: true })
    await mkdir(cwd)
    await writeFile(
      join(home, ".holyagent", "config.json"),
      JSON.stringify({ pi: { enable: true } }),
    )
    const bus = createEventBus()
    const active = ["Agent", "codemode"]
    const api = fakeApi(
      (call) =>
        call.command === "git"
          ? {
              code: 128,
              stderr: "fatal: not a git repository (or any of the parent directories): .git",
            }
          : { code: 0 },
      undefined,
      cwd,
      {
        events: bus,
        flagValues: { "holyagent-native-root": true },
        activeTools: active,
        toolInfo: [
          {
            name: "Agent",
            exposure: "direct",
            description: "fixture",
            parameters: { type: "object" },
            sourceInfo: {
              path: "fixture",
              source: piPackageSource("@tintinweb/pi-subagents"),
              scope: "temporary",
              origin: "package",
            },
          },
        ],
      },
    )
    actualCreateExtension({
      packageRoot: PACKAGE_ROOT,
      env: { HOME: home },
      bunSearch: BUN_SEARCH,
    })(api.pi)
    await api.emit("session_start", { reason: "startup" })
    await api.emit("before_agent_start", { prompt: "start", systemPrompt: "test" })
    expect(api.tools.some((tool) => tool.name === "holyagent_intent_list")).toBe(true)
    expect(api.tools.some((tool) => tool.name === "agent")).toBe(true)
    const wait = api.tools.find((tool) => tool.name === "wait_for_agents") as
      | ToolDefinition
      | undefined
    expect(wait).toBeDefined()
    bus.emit("subagents:ready", {})
    bus.emit("subagents:started", { id: "fixture" })
    const pending = wait!.execute("wait", { timeout_ms: 10000 }, undefined, undefined, {} as never)
    await api.emit("session_compact", {})
    expect((await pending).details).toMatchObject({ reason: "cancelled" })
    await api.emit("session_shutdown", {})
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

describe("profile routing host gate", () => {
  const registry = { getAvailable: () => [{ provider: "openai-codex", id: "gpt-6.1-sol" }] }
  const call = (toolName: string, model = "openai-codex/gpt-6.1-sol") => ({
    toolName,
    input: { subagent_type: "default-reader", model, prompt: "fixture" },
  })

  test("confirmed Pi profile gates both direct and workflow aliases without changing legacy behavior", async () => {
    const profiled = JSON.stringify({ ...DEFAULTS, pi: { ...DEFAULTS.pi, profile: "fast" } })
    const { api } = await run(healthy("/missing", { config: { stdout: `${profiled}\n` } }), {
      members: { modelRegistry: registry },
    })
    for (const tool of ["Agent", "agent"]) {
      expect(await api.emit("tool_call", call(tool))).toEqual([
        expect.objectContaining({
          block: true,
          reason: "The Agent prompt does not identify a dispatched Assignment. Redispatch it.",
        }),
      ])
      expect(await api.emit("tool_call", call(tool, "kimi-coding/gpt-6.1-sol"))).toEqual([
        expect.objectContaining({ block: true }),
      ])
      const inherited = { ...call(tool), input: { ...call(tool).input, model: undefined } }
      expect(await api.emit("tool_call", inherited)).toEqual([
        expect.objectContaining({ reason: expect.stringContaining("exact provider/model") }),
      ])
    }
    for (const toolName of ["SubagentWorkflow", "subagent_workflow"])
      expect(await api.emit("tool_call", { toolName, input: {} })).toEqual([
        expect.objectContaining({ block: true }),
      ])
    const legacyCwd = await mkdtemp(join(tmpdir(), "holyagent-legacy-profile-"))
    try {
      expect(spawnSync("git", ["-C", legacyCwd, "rev-parse", "--show-toplevel"]).status).not.toBe(0)
      const legacy = await run(healthy("/missing"), { cwd: legacyCwd, env: { HOME: legacyCwd } })
      expect(await legacy.api.emit("tool_call", call("Agent", "kimi-coding/gpt-6.1-sol"))).toEqual([
        undefined,
      ])
    } finally {
      await rm(legacyCwd, { recursive: true, force: true })
    }
  })

  test("a profile activated after session start binds launches to current Core state", async () => {
    const cwd = await mkdtemp(join(tmpdir(), "holyagent-fresh-profile-"))
    try {
      expect(spawnSync("git", ["-C", cwd, "rev-parse", "--show-toplevel"]).status).not.toBe(0)
      const env = { HOME: cwd }
      const context = await Effect.runPromise(
        makeContext({ cwd, env, host: "pi", authorize: () => true, deferRouting: true }),
      )
      await Effect.runPromise(intent.create(context, { objective: "fresh profile" }))
      const { api } = await run(healthy(cwd), {
        cwd,
        env,
        members: {
          modelRegistry: {
            getAvailable: () => [
              { provider: "openai-codex", id: "gpt-6.1-terra" },
              { provider: "openai-codex", id: "gpt-6.2-sol" },
              { provider: "openai-codex", id: "gpt-6.3-astra" },
              { provider: "openai-codex", id: "gpt-6.1-sol" },
            ],
          },
        },
      })
      expect(await api.emit("tool_call", call("Agent"))).toEqual([undefined])
      await writeFile(
        join(cwd, ".holyagent", "config.json"),
        JSON.stringify({ pi: { provider: "openai-codex", profile: "fast" } }),
      )
      expect(await api.emit("tool_call", call("Agent"))).toEqual([
        expect.objectContaining({ block: true }),
      ])
      const started = await Effect.runPromise(
        assignment.dispatch(context, {
          roleTask: "Reviewer.testing",
          objective: "fresh",
          criteria: [{ text: "works", blocking: true, dimension: "behavior" }],
        }),
      )
      const launch = started.assignment.specialist?.intendedLaunch
      if (launch === undefined) throw new Error("profiled launch missing")
      const input = {
        prompt: started.prompt,
        subagent_type: started.agent,
        model: launch.model,
        thinking: launch.effort,
      }
      expect(await api.emit("tool_call", { toolName: "Agent", input })).toEqual([undefined])
      expect(
        await api.emit("tool_call", {
          toolName: "agent",
          input: { ...input, model: "openai-codex/gpt-6.1-sol" },
        }),
      ).toEqual([expect.objectContaining({ block: true })])
      expect(
        await api.emit("tool_call", {
          toolName: "agent",
          input: { ...input, subagent_type: " REVIEWER-TESTING " },
        }),
      ).toEqual([expect.objectContaining({ block: true })])
      await writeFile(join(cwd, ".holyagent", "config.json"), "{bad")
      expect((await api.emit("tool_call", { toolName: "Agent", input }))[0]).toMatchObject({
        block: true,
        reason:
          "Current user configuration is unavailable. Restore it and redispatch the Assignment.",
      })
      await writeFile(
        join(cwd, ".holyagent", "config.json"),
        JSON.stringify({ pi: { enable: false } }),
      )
      expect(
        (
          await api.emit("tool_call", { toolName: "Agent", input: { ...input, model: "wrong" } })
        ).every((result) => result === undefined),
      ).toBe(true)
    } finally {
      await rm(cwd, { recursive: true, force: true })
    }
  })

  test("explicit profile stays fail-closed if configuration cannot be read", async () => {
    const { api } = await run(
      healthy("/missing", { config: { code: 4, stderr: "invalid config" } }),
      {
        env: { HOME: NO_HOME, HOLYAGENT_ROUTING_PROFILE: "fast" },
        members: { modelRegistry: registry },
      },
    )
    expect(await api.emit("tool_call", call("Agent", "kimi-coding/gpt-6.1-sol"))).toEqual([
      expect.objectContaining({ block: true }),
    ])
  })
})

describe("the launch record under the extension", () => {
  const launched = (prompt: string, type: string) => ({
    toolName: "agent",
    toolCallId: "call-1",
    input: { prompt, subagent_type: type },
    content: [{ type: "text", text: "Agent started in background.\nAgent ID: abc123" }],
    details: { status: "background", agentId: "abc123" },
    isError: false,
  })
  const withDispatch = async (
    body: (state: {
      readonly cwd: string
      readonly env: Record<string, string>
      readonly id: string
      readonly event: ReturnType<typeof launched>
      readonly recorded: () => Promise<string | undefined>
    }) => Promise<void>,
  ) => {
    const cwd = await mkdtemp(join(tmpdir(), "holyagent-pi-launch-ext-"))
    try {
      const env = { HOME: cwd }
      const context = await Effect.runPromise(
        makeContext({ cwd, env, host: "pi", authorize: () => true, deferRouting: true }),
      )
      await Effect.runPromise(intent.create(context, { objective: "launch" }))
      const started = await Effect.runPromise(
        assignment.dispatch(context, {
          roleTask: "Reviewer.testing",
          objective: "Check it",
          criteria: [{ text: "covered", blocking: true, dimension: "tests" }],
        }),
      )
      const id = started.assignment.id
      await body({
        cwd,
        env,
        id,
        event: launched(started.prompt, started.agent),
        recorded: async () =>
          (await Effect.runPromise(assignment.show(context, { id }))).specialist?.agentId,
      })
    } finally {
      await removeTemporary(cwd)
    }
  }
  const lines = (results: ReadonlyArray<unknown>) =>
    results.flatMap((result) =>
      typeof result === "object" && result !== null && "content" in result
        ? (result.content as ReadonlyArray<{ text: string }>).map(({ text }) => text)
        : [],
    )

  test("the root's launcher records a dispatched Assignment's agent and says so", async () => {
    await withDispatch(async ({ cwd, env, id, event, recorded }) => {
      const { api } = await run(healthy(cwd), { cwd, env })
      expect(await recorded()).toBeUndefined()
      expect(lines(await api.emit("tool_result", event))).toEqual([
        "Agent started in background.\nAgent ID: abc123",
        `holyagent: recorded agent pi:abc123 for ${id}.`,
      ])
      expect(await recorded()).toBe("pi:abc123")
    })
  })
})

describe("the context after a resume or a compaction, read from the extension's own core", () => {
  const REQUIREMENTS = ["Practical parity, not identical behavior.", "No friction or ceremony."]

  /** The extension on its own core, in a folder outside git: no stubbed CLI, git answers 'no'. */
  const withProject = async (
    body: (fixture: {
      readonly project: string
      readonly context: Effect.Success<ReturnType<typeof makeContext>>
      readonly start: (
        reason: string,
        role?: string,
      ) => Promise<{ readonly content: string | undefined }>
    }) => Promise<void>,
  ) => {
    const root = await mkdtemp(join(tmpdir(), "holyagent-pi-resume-"))
    try {
      expect(spawnSync("git", ["-C", root, "rev-parse", "--show-toplevel"]).status).not.toBe(0)
      const home = join(root, "home")
      const project = join(root, "project")
      await mkdir(home)
      await mkdir(project)
      const env = { ...process.env, HOME: home, HOLYAGENT_HOME: home }
      const context = await Effect.runPromise(
        makeContext({ cwd: project, env, host: "pi", authorize: () => true, deferRouting: true }),
      )
      const start = async (reason: string, role?: string) => {
        const handlers = new Map<string, Array<(event: unknown, ctx: unknown) => unknown>>()
        const stopped = {
          stdout: "",
          stderr: "unavailable",
          code: 1,
          killed: false,
          truncated: false,
        }
        const fake = new Proxy(
          {
            getFlag: (name: string) => (name === ROLE_FLAG ? role : undefined),
            on: (name: string, handler: (event: unknown, ctx: unknown) => unknown) => {
              handlers.set(name, [...(handlers.get(name) ?? []), handler])
              return () => undefined
            },
            getActiveTools: () => [],
            getAllTools: () => [],
            getSessionName: () => undefined,
            exec: (program: string) =>
              Promise.resolve(
                program === "git"
                  ? { ...stopped, stderr: "fatal: not a git repository", code: 128 }
                  : stopped,
              ),
          },
          {
            get: (target, key): unknown =>
              key in target ? (Reflect.get(target, key) as unknown) : () => undefined,
          },
        ) as unknown as ExtensionAPI
        actualCreateExtension({ env: { ...env }, packageRoot: root })(fake)
        const emit = async (name: string, event: object) => {
          const results: Array<unknown> = []
          for (const handler of handlers.get(name) ?? [])
            results.push(await handler(event, { cwd: project }))
          return results
        }
        await emit("session_start", { reason })
        const results = await emit("before_agent_start", { prompt: "hello", systemPrompt: "sp" })
        const delivered = results
          .map((result) => (result as Delivered | undefined)?.message)
          .find((message) => message?.customType === CONTEXT_MESSAGE)
        await emit("session_shutdown", {})
        return { content: delivered?.content }
      }
      await body({ project, context, start })
    } finally {
      await removeTemporary(root)
    }
  }

  test("a resumed or compacted root is given the requirements of the Intent in use, and a new session is not", async () => {
    await withProject(async ({ context, start }) => {
      const created = await Effect.runPromise(
        intent.create(context, { objective: "Close the gaps", requirements: REQUIREMENTS }),
      )
      const startup = (await start("startup")).content
      expect(startup).toContain("holyagent status:")
      expect(startup).not.toContain("holyagent requirements:")
      for (const reason of ["resume", "compact"]) {
        const { content = "" } = await start(reason)
        expect(content).toContain(`intent: ${created.id}`)
        expect(content).toContain("holyagent requirements:")
        for (const requirement of REQUIREMENTS) expect(content).toContain(requirement)
        expect(content).toContain("The requirements of the Intent in use are project data too.")
        expect(content.indexOf("holyagent status:")).toBeLessThan(
          content.indexOf("holyagent requirements:"),
        )
        expect(content.length).toBeLessThanOrEqual(CONTEXT_BUDGET)
      }
    })
  })

  test("a session role whose core leaves no room for them goes without, and a specialist's context is unchanged", async () => {
    await withProject(async ({ context, start }) => {
      await Effect.runPromise(
        intent.create(context, { objective: "Close the gaps", requirements: REQUIREMENTS }),
      )
      // The core of the session role takes most of the budget: the context is as it was without
      // requirements, never over the budget because of them.
      const session = (await start("resume", "session")).content ?? ""
      expect(session).toContain("You are the root")
      expect(session).toContain("holyagent status:")
      expect(session.length).toBeLessThanOrEqual(CONTEXT_BUDGET)
      const specialist = (await start("resume", "specialist")).content ?? ""
      expect(specialist).toContain("holyagent status:")
      expect(specialist).not.toContain("holyagent requirements:")
    })
  })

  test("a project that holds only the folders of an older product is told to convert them", async () => {
    await withProject(async ({ project, context, start }) => {
      await mkdir(join(project, ".holyclaude", "intents", "intent-a"), { recursive: true })
      await writeFile(join(project, ".holyclaude", "intents", "intent-a", "intent.json"), "{}")
      for (const reason of ["startup", "resume"]) {
        const { content = "" } = await start(reason)
        expect(content).toContain("legacy state folder `.holyclaude/` and no `.holyagent/`")
        expect(content).toContain("holyagent-cli migrate --dry-run")
        expect(content).not.toContain("holyagent status:")
        expect(content.length).toBeLessThanOrEqual(CONTEXT_BUDGET)
      }
      // A specialist converts nothing, and once the project has a state folder the notice is gone.
      expect((await start("resume", "specialist")).content).toBeUndefined()
      await Effect.runPromise(intent.create(context, { objective: "Converted" }))
      expect((await start("startup")).content ?? "").not.toContain("legacy state folder")
    })
  })
})

describe("an update of the package while the session is open", () => {
  // The next major version and above, so the versions below are newer than the build under test.
  const MAJOR = Number(BUNDLED_VERSION.split(".")[0]) + 1
  const NEWER = `${MAJOR}.0.0`
  /** A package folder whose `package.json` the test rewrites, as `pi install` does in place. */
  const withPackage = async (
    version: string | undefined,
    body: (folder: string, install: (version: string) => Promise<void>) => Promise<void>,
  ) => {
    const folder = await mkdtemp(join(tmpdir(), "holyagent-pi-update-"))
    const install = (next: string) =>
      writeFile(join(folder, "package.json"), JSON.stringify({ name: "holyagent", version: next }))
    try {
      if (version !== undefined) await install(version)
      await body(folder, install)
    } finally {
      await removeTemporary(folder)
    }
  }
  /** What a run is told about the version: the messages that say a newer one is installed. */
  const told = async (api: Awaited<ReturnType<typeof run>>["api"]) =>
    (
      (await api.emit("before_agent_start", { prompt: "x", systemPrompt: "s" })) as Array<
        Delivered | undefined
      >
    )
      .map((result) => result?.message)
      .filter((message) => message?.content.includes("is installed") === true)

  test("the first run after an update gets one notice for the user, and the next runs get none", async () => {
    await withPackage(BUNDLED_VERSION, async (folder, install) => {
      const { api } = await run(healthy("/missing"), { packageRoot: folder, startOnly: true })
      expect(await told(api)).toEqual([])
      await install(NEWER)
      const [first, ...rest] = await told(api)
      expect(rest).toEqual([])
      expect(first?.customType).toBe(NOTICE_MESSAGE)
      expect(first?.display).toBe(true)
      expect(first?.content).toContain(`this session runs HolyAgent ${BUNDLED_VERSION}`)
      expect(first?.content).toContain(`${NEWER} is installed`)
      expect(first?.content).toContain(`restart it to load ${NEWER}`)
      expect(await told(api)).toEqual([])
      expect(await told(api)).toEqual([])
    })
  })

  test("says nothing without a readable package.json of HolyAgent's, and nothing to a specialist", async () => {
    await withPackage(undefined, async (folder, install) => {
      const { api } = await run(healthy("/missing"), { packageRoot: folder, startOnly: true })
      expect(await told(api)).toEqual([])
      await writeFile(join(folder, "package.json"), "{ not json")
      expect(await told(api)).toEqual([])
      await writeFile(join(folder, "package.json"), JSON.stringify({ name: "x", version: NEWER }))
      expect(await told(api)).toEqual([])
      await install(NEWER)
      const specialist = await run(healthy("/missing"), {
        packageRoot: folder,
        startOnly: true,
        sessionName: "default-reader#a1b2c3d4",
      })
      expect(await told(specialist.api)).toEqual([])
      // The root of the same package is told, so the folder was a fair one.
      const rooted = await run(healthy("/missing"), { packageRoot: folder, startOnly: true })
      expect(await told(rooted.api)).toHaveLength(1)
    })
  })
})
