import { describe, expect, test } from "bun:test"
import { spawnSync } from "node:child_process"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import {
  type AgentSession,
  createAgentSessionFromServices,
  createAgentSessionServices,
  type ExtensionUIContext,
  SessionManager,
} from "@earendil-works/pi-coding-agent"

import { createExtension, packageChildName } from "../src/extension.ts"
import { drivenByPerson, NATIVE_ROOT_FLAG, nativeRootGranted } from "../src/native-tools.ts"
import { T3_MCP_URL_ENV, T3_RUNTIME_MODE_ENV } from "../src/t3.ts"

// What Pi binds to a top-level session in its terminal UI or RPC mode, which also leaves `hasUI`
// true for any RPC automation; a child of the subagent package is bound with `onError` alone,
// which leaves Pi's no-op context and no mode.
const userInterface = new Proxy({}, { get: () => () => undefined }) as unknown as ExtensionUIContext

const NATIVE = "holyagent_intent_create"
const WAIT = "wait_for_agents"

interface Fixture {
  readonly cwd: string
  readonly home: string
  readonly project: string
  readonly userConfig: string
  readonly projectConfig: string
  readonly sessions: AgentSession[]
}

const withFixture = async (body: (fixture: Fixture) => Promise<void>) => {
  const cwd = await mkdtemp(join(tmpdir(), "holyagent-native-default-"))
  const home = join(cwd, "home")
  const project = join(cwd, "project")
  const sessions: AgentSession[] = []
  try {
    expect(spawnSync("git", ["-C", cwd, "rev-parse", "--show-toplevel"]).status).not.toBe(0)
    await mkdir(join(home, ".holyagent"), { recursive: true })
    await mkdir(join(project, ".holyagent"), { recursive: true })
    const userConfig = join(home, ".holyagent", "config.json")
    const projectConfig = join(project, ".holyagent", "config.json")
    await writeFile(userConfig, JSON.stringify({ pi: { enable: true } }))
    await body({ cwd, home, project, userConfig, projectConfig, sessions })
  } finally {
    for (const session of sessions) session.dispose()
    await rm(cwd, { recursive: true, force: true })
  }
}

interface Launch {
  /** Bind a user interface in this mode, as Pi's terminal UI (`tui`) and RPC mode do. */
  readonly mode?: "tui" | "rpc"
  /** Run as T3 Code hosts Pi: the variables its bridge sets (it drives Pi in RPC mode). */
  readonly t3?: boolean
  /** Pass `--holyagent-native-root`. */
  readonly flag?: boolean
  /** The session name the subagent package gives a child, set before the extensions bind. */
  readonly name?: string
}

/** A real Pi session, with the real extension, started the way Pi or the subagent package does. */
const start = async (fixture: Fixture, launch: Launch): Promise<AgentSession> => {
  // T3 Code's variables may be set in the shell that runs the tests, and they decide what an RPC
  // session is, so only a launch with `t3` gets them.
  const { [T3_RUNTIME_MODE_ENV]: _mode, [T3_MCP_URL_ENV]: _bridge, ...ambient } = process.env
  const env = {
    ...ambient,
    HOME: fixture.home,
    HOLYAGENT_HOME: fixture.home,
    ...(launch.t3 === true ? { [T3_RUNTIME_MODE_ENV]: "full-access" } : {}),
  }
  const services = await createAgentSessionServices({
    cwd: fixture.project,
    agentDir: join(fixture.cwd, `agent-${fixture.sessions.length}`),
    ...(launch.flag === true
      ? { extensionFlagValues: new Map<string, string | boolean>([[NATIVE_ROOT_FLAG, true]]) }
      : {}),
    resourceLoaderOptions: {
      noSkills: true,
      noPromptTemplates: true,
      noThemes: true,
      noContextFiles: true,
      extensionFactories: [
        { name: "holyagent", factory: createExtension({ packageRoot: fixture.cwd, env }) },
      ],
    },
  })
  const { session } = await createAgentSessionFromServices({
    services,
    sessionManager: SessionManager.inMemory(fixture.project),
  })
  fixture.sessions.push(session)
  if (launch.name !== undefined) session.setSessionName(launch.name)
  await session.bindExtensions(
    launch.mode === undefined
      ? { onError: () => {} }
      : { uiContext: userInterface, mode: launch.mode, onError: () => {} },
  )
  return session
}

const holds = (session: AgentSession) => ({
  native: session.getCallableToolNames().includes(NATIVE),
  wait: session.getActiveToolNames().includes(WAIT),
})
const granted = { native: true, wait: true }
const denied = { native: false, wait: false }

/** The launches a person drives: Pi's terminal UI, and T3 Code over RPC mode. */
const PERSON: ReadonlyArray<Launch> = [{ mode: "tui" }, { mode: "rpc", t3: true }]

describe("the native root capability by default", () => {
  test("the terminal UI root gets the native tools and the wait with no flag", async () => {
    await withFixture(async (fixture) => {
      const root = await start(fixture, { mode: "tui" })
      expect(holds(root)).toEqual(granted)
      const create = root.getToolDefinition(NATIVE)
      if (create === undefined) throw new Error("native tool missing")
      const created = await create.execute(
        "create",
        { objective: "default root fixture" },
        undefined,
        undefined,
        { cwd: fixture.project } as never,
      )
      expect(created.isError).toBeUndefined()
      expect(created.details).toMatchObject({
        ok: true,
        data: { objective: "default root fixture" },
      })
    })
  }, 15000)

  test("a root hosted by T3 Code gets them with no flag", async () => {
    await withFixture(async (fixture) => {
      expect(holds(await start(fixture, { mode: "rpc", t3: true }))).toEqual(granted)
    })
  }, 15000)

  test("RPC automation that T3 Code does not host gets them only through the explicit flag", async () => {
    await withFixture(async (fixture) => {
      // Pi binds a user interface in RPC mode whoever drives it, so `hasUI` is true here.
      expect(holds(await start(fixture, { mode: "rpc" }))).toEqual(denied)
      expect(holds(await start(fixture, { mode: "rpc", flag: true }))).toEqual(granted)
    })
  }, 30000)

  test("T3 Code's variables grant nothing outside its RPC mode", async () => {
    await withFixture(async (fixture) => {
      expect(holds(await start(fixture, { t3: true }))).toEqual(denied)
    })
  }, 15000)

  test("a session of the subagent package never gets them, whatever its mode or flag", async () => {
    await withFixture(async (fixture) => {
      // The package names every child `<agent type>#<8 hex digits>`: the specialists, its own
      // `general-purpose` and `Explore` agents and any custom agent.
      for (const name of [
        "general-purpose#1a2b3c4d",
        "Explore#deadbeef",
        "reviewer-code#0badf00d",
        "worker-implementation#12345678",
        "my custom agent#cafe1234",
      ]) {
        for (const launch of [...PERSON, { mode: "rpc" as const }, {}]) {
          for (const flag of [true, false]) {
            const child = await start(fixture, { ...launch, flag, name })
            expect({ name, launch, flag, ...holds(child) }).toEqual({
              name,
              launch,
              flag,
              ...denied,
            })
            expect(child.getToolDefinition(NATIVE)).toBeUndefined()
          }
        }
      }
    })
  }, 60000)

  test("a child bound as the package binds it, with no mode and no flag, gets nothing", async () => {
    await withFixture(async (fixture) => {
      const child = await start(fixture, { name: "general-purpose#1a2b3c4d" })
      expect(holds(child)).toEqual(denied)
    })
  }, 15000)

  test("a root that is renamed to a child's name loses its capability and its stale tools refuse", async () => {
    await withFixture(async (fixture) => {
      const root = await start(fixture, { mode: "tui" })
      expect(holds(root)).toEqual(granted)
      const stale = root.getToolDefinition("holyagent_intent_list")
      root.setSessionName("general-purpose#1a2b3c4d")
      const refused = await stale?.execute("stale", {}, undefined, undefined, {
        cwd: fixture.project,
      } as never)
      expect(refused?.isError).toBe(true)
      await root.reload()
      expect(holds(root)).toEqual(denied)
    })
  }, 15000)

  test("a session no person drives gets them only through the explicit flag", async () => {
    await withFixture(async (fixture) => {
      expect(holds(await start(fixture, {}))).toEqual(denied)
      expect(holds(await start(fixture, { flag: true }))).toEqual(granted)
      for (const launch of PERSON)
        expect(holds(await start(fixture, { ...launch, flag: true }))).toEqual(granted)
    })
  }, 30000)

  test("a configuration that is off or unreadable keeps the default root closed, as it does the flag", async () => {
    await withFixture(async (fixture) => {
      const closed = async (why: string) => {
        for (const launch of [...PERSON, { flag: true }, { mode: "tui" as const, flag: true }]) {
          const session = await start(fixture, launch)
          expect({ why, launch, ...holds(session) }).toEqual({ why, launch, ...denied })
        }
      }
      await writeFile(fixture.userConfig, JSON.stringify({ pi: { enable: false } }))
      await closed("user config off")
      await writeFile(fixture.userConfig, "{")
      await closed("user config unreadable")
      await writeFile(fixture.userConfig, JSON.stringify({ pi: { enable: true } }))
      await writeFile(fixture.projectConfig, JSON.stringify({ pi: { enable: false } }))
      await closed("project config off")
      await writeFile(fixture.projectConfig, "{")
      await closed("project config unreadable")
      await writeFile(fixture.projectConfig, JSON.stringify({ pi: { enable: true } }))
      expect(holds(await start(fixture, { mode: "tui" }))).toEqual(granted)
    })
  }, 60000)
})

describe("the grant rule", () => {
  const pi = (flag: string | boolean | undefined) => ({ getFlag: () => flag })

  test("needs the root role, then the flag or a session a person drives", () => {
    const yes = () => true
    const no = () => false
    expect(nativeRootGranted(pi(undefined), yes, yes)).toBe(true)
    expect(nativeRootGranted(pi(true), yes)).toBe(true)
    expect(nativeRootGranted(pi(undefined), yes)).toBe(false)
    expect(nativeRootGranted(pi(undefined), yes, no)).toBe(false)
    expect(nativeRootGranted(pi(true), no, yes)).toBe(false)
    expect(nativeRootGranted(pi("true"), yes, no)).toBe(false)
  })

  test("denies when the role, the flag or the person check throws", () => {
    const boom = () => {
      throw new Error("stale")
    }
    expect(nativeRootGranted(pi(true), boom, () => true)).toBe(false)
    expect(nativeRootGranted(pi(undefined), () => true, boom)).toBe(false)
    expect(
      nativeRootGranted(
        { getFlag: boom },
        () => true,
        () => true,
      ),
    ).toBe(false)
  })

  test("a person drives the terminal UI and T3 Code, and no other mode", () => {
    const t3 = { [T3_RUNTIME_MODE_ENV]: "full-access" }
    const bridge = { [T3_MCP_URL_ENV]: "http://127.0.0.1:1/mcp" }
    // The terminal UI, with or without T3's variables.
    expect(drivenByPerson({ mode: "tui" }, {})).toBe(true)
    expect(drivenByPerson({ mode: "tui" }, t3)).toBe(true)
    // T3 Code: RPC mode and one of the variables its bridge sets.
    expect(drivenByPerson({ mode: "rpc" }, t3)).toBe(true)
    expect(drivenByPerson({ mode: "rpc" }, bridge)).toBe(true)
    // RPC automation: a user interface is bound, but nothing says T3 Code hosts it.
    expect(drivenByPerson({ mode: "rpc" }, {})).toBe(false)
    expect(
      drivenByPerson({ mode: "rpc" }, { [T3_RUNTIME_MODE_ENV]: "  ", [T3_MCP_URL_ENV]: "" }),
    ).toBe(false)
    // Modes with no user interface, T3's variables or not.
    for (const mode of ["print", "json"] as const) {
      expect(drivenByPerson({ mode }, {})).toBe(false)
      expect(drivenByPerson({ mode }, t3)).toBe(false)
    }
  })

  test("reads the subagent package's session name for every agent type", () => {
    for (const name of ["general-purpose#1a2b3c4d", "Explore#deadbeef", "a b#00000000"])
      expect(packageChildName(name)).toBe(true)
    for (const name of [
      undefined,
      "",
      "root",
      "feature#",
      "notes#1a2b3c4",
      "x#1A2B3C4D",
      "x#1a2b3c4dd",
    ])
      expect(packageChildName(name)).toBe(false)
  })
})
