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
import { NATIVE_ROOT_FLAG, nativeRootGranted } from "../src/native-tools.ts"

// What Pi binds to a top-level session in its terminal UI or RPC mode; a child of the subagent
// package is bound with `onError` alone, which leaves Pi's no-op context and `hasUI` false.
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
  /** Bind a user interface, as Pi's terminal UI and RPC mode do. */
  readonly ui?: boolean
  /** Pass `--holyagent-native-root`. */
  readonly flag?: boolean
  /** The session name the subagent package gives a child, set before the extensions bind. */
  readonly name?: string
}

/** A real Pi session, with the real extension, started the way Pi or the subagent package does. */
const start = async (fixture: Fixture, launch: Launch): Promise<AgentSession> => {
  const env = { ...process.env, HOME: fixture.home, HOLYAGENT_HOME: fixture.home }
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
    launch.ui === true
      ? { uiContext: userInterface, mode: "rpc", onError: () => {} }
      : { onError: () => {} },
  )
  return session
}

const holds = (session: AgentSession) => ({
  native: session.getCallableToolNames().includes(NATIVE),
  wait: session.getActiveToolNames().includes(WAIT),
})
const granted = { native: true, wait: true }
const denied = { native: false, wait: false }

describe("the native root capability by default", () => {
  test("a root session bound to a user interface gets the native tools and the wait with no flag", async () => {
    await withFixture(async (fixture) => {
      const root = await start(fixture, { ui: true })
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

  test("a session of the subagent package never gets them, whatever interface or flag it has", async () => {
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
        for (const ui of [true, false]) {
          for (const flag of [true, false]) {
            const child = await start(fixture, { ui, flag, name })
            expect({ name, ui, flag, ...holds(child) }).toEqual({ name, ui, flag, ...denied })
            expect(child.getToolDefinition(NATIVE)).toBeUndefined()
          }
        }
      }
    })
  }, 60000)

  test("a child bound as the package binds it, with no interface and no flag, gets nothing", async () => {
    await withFixture(async (fixture) => {
      const child = await start(fixture, { name: "general-purpose#1a2b3c4d" })
      expect(holds(child)).toEqual(denied)
    })
  }, 15000)

  test("a root that is renamed to a child's name loses its capability and its stale tools refuse", async () => {
    await withFixture(async (fixture) => {
      const root = await start(fixture, { ui: true })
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

  test("a session with no user interface gets them only through the explicit flag", async () => {
    await withFixture(async (fixture) => {
      expect(holds(await start(fixture, {}))).toEqual(denied)
      expect(holds(await start(fixture, { flag: true }))).toEqual(granted)
      expect(holds(await start(fixture, { ui: true, flag: true }))).toEqual(granted)
    })
  }, 30000)

  test("a configuration that is off or unreadable keeps the default root closed, as it does the flag", async () => {
    await withFixture(async (fixture) => {
      const closed = async (why: string) => {
        for (const launch of [{ ui: true }, { flag: true }, { ui: true, flag: true }]) {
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
      expect(holds(await start(fixture, { ui: true }))).toEqual(granted)
    })
  }, 60000)
})

describe("the grant rule", () => {
  const pi = (flag: string | boolean | undefined) => ({ getFlag: () => flag })

  test("needs the root role, then the flag or a user interface", () => {
    const yes = () => true
    const no = () => false
    expect(nativeRootGranted(pi(undefined), yes, yes)).toBe(true)
    expect(nativeRootGranted(pi(true), yes)).toBe(true)
    expect(nativeRootGranted(pi(undefined), yes)).toBe(false)
    expect(nativeRootGranted(pi(undefined), yes, no)).toBe(false)
    expect(nativeRootGranted(pi(true), no, yes)).toBe(false)
    expect(nativeRootGranted(pi("true"), yes, no)).toBe(false)
  })

  test("denies when the role, the flag or the interface check throws", () => {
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
