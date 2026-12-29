import { describe, expect, test } from "bun:test"
import { spawnSync } from "node:child_process"
import { copyFile, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"

import {
  createAgentSessionFromServices,
  createAgentSessionServices,
  createCodemodeExtension,
  SessionManager,
} from "@earendil-works/pi-coding-agent"

import { COMMANDS } from "../../../runtime/src/cli/commands.ts"
import { CAPABILITIES, inventory } from "../../../runtime/src/native/catalog.ts"
import { decodeRecord } from "../../../runtime/src/toon.ts"
import { createExtension, ROLE_FLAG } from "../src/extension.ts"
import { NATIVE_ROOT_FLAG, type NativeTools, registerNativeTools } from "../src/native-tools.ts"

const assertOutsideGit = (cwd: string) => {
  expect(spawnSync("git", ["-C", cwd, "rev-parse", "--show-toplevel"]).status).not.toBe(0)
}

describe("direct native operation boundaries", () => {
  test("the complete CLI inventory is explicitly classified", () => {
    for (const command of COMMANDS) expect(CAPABILITIES[command.path.join(" ")]).toBeDefined()
    expect(inventory(false)).toEqual([])
    expect(inventory(true)).toContain("status")
  })

  test("actual SDK and codemode invoke direct core, revoke, and deny child flags", async () => {
    const cwd = await mkdtemp(join(tmpdir(), "holyagent-native-sdk-"))
    try {
      assertOutsideGit(cwd)
      let rootTools: NativeTools | undefined
      const build = async (root: boolean) => {
        const services = await createAgentSessionServices({
          cwd,
          agentDir: join(cwd, "agent"),
          ...(root ? { extensionFlagValues: new Map([[NATIVE_ROOT_FLAG, true]]) } : {}),
          resourceLoaderOptions: {
            noSkills: true,
            noPromptTemplates: true,
            noThemes: true,
            noContextFiles: true,
            extensionFactories: [
              { name: "codemode", factory: createCodemodeExtension({ models: false }) },
              {
                name: "native",
                factory: (pi) => {
                  const native = registerNativeTools(pi, {
                    env: { ...process.env, HOME: cwd, HOLYAGENT_HOME: cwd },
                    isRoot: () => root,
                  })
                  if (root) rootTools = native
                  pi.on("session_start", () => native.setEnabled(true))
                },
              },
            ],
          },
        })
        const { session } = await createAgentSessionFromServices({
          services,
          sessionManager: SessionManager.inMemory(cwd),
        })
        await session.bindExtensions({ onError: () => {} })
        return session
      }
      const root = await build(true)
      const child = await build(false)
      child.setSessionName("root#forged")
      try {
        expect(root.getCallableToolNames()).toContain("holyagent_intent_create")
        expect(child.getCallableToolNames()).not.toContain("holyagent_intent_create")
        root.setActiveToolsByName([...root.getActiveToolNames(), "codemode"])
        root.agent.state.messages.push({
          role: "assistant",
          content: [],
          api: "openai-completions",
          provider: "fixture",
          model: "fixture",
          usage: {
            input: 0,
            output: 0,
            cacheRead: 0,
            cacheWrite: 0,
            totalTokens: 0,
            cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
          },
          stopReason: "toolUse",
          timestamp: Date.now(),
        })
        const code = root.agent.state.tools.find((tool) => tool.name === "codemode")
        if (code === undefined) throw new Error("codemode unavailable")
        expect(
          JSON.stringify(
            await code.execute("parent", {
              code: 'text(await tools.holyagent_intent_create({objective:"SDK fixture"}))',
            }),
          ),
        ).toContain("intent-")
        expect(
          JSON.stringify(
            await code.execute("parent", { code: "text(await tools.holyagent_intent_list({}))" }),
          ),
        ).toContain("SDK fixture")
        expect(
          JSON.stringify(
            await code.execute("parent", {
              code: 'try { await tools.holyagent_intent_create({objective:"bad",extra:true}) } catch(e) { text(String(e)) }',
            }),
          ),
        ).toContain("excess")
        expect(
          JSON.stringify(
            await code.execute("parent", {
              code: 'try { await tools.holyagent_state_mode({mode:"local"}) } catch(e) { text(String(e)) }',
            }),
          ),
        ).toContain("approval")
        const controller = new AbortController()
        controller.abort()
        const preCancelled = await root
          .getToolDefinition("holyagent_intent_create")
          ?.execute("cancelled", { objective: "cancelled fixture" }, controller.signal, undefined, {
            cwd,
          } as never)
        expect(preCancelled?.isError).toBe(true)
        expect(
          JSON.stringify(
            await code.execute("parent", { code: "text(await tools.holyagent_intent_list({}))" }),
          ),
        ).not.toContain("cancelled fixture")
        const stale = root.getToolDefinition("holyagent_intent_list")
        rootTools?.setEnabled(false)
        expect(root.getCallableToolNames()).not.toContain("holyagent_intent_list")
        const denied = await stale?.execute("stale", {}, undefined, undefined, { cwd } as never)
        expect(denied?.isError).toBe(true)
        await root.reload()
        await child.reload()
        expect(root.getCallableToolNames()).toContain("holyagent_intent_create")
        expect(child.getCallableToolNames()).not.toContain("holyagent_intent_create")
      } finally {
        root.dispose()
        child.dispose()
      }
    } finally {
      await rm(cwd, { recursive: true, force: true })
    }
  }, 15000)

  test("the real Pi SDK grants native wait and Core only to an authorized root", async () => {
    const cwd = await mkdtemp(join(tmpdir(), "holyagent-native-role-"))
    const home = join(cwd, "home")
    const project = join(cwd, "project")
    try {
      assertOutsideGit(cwd)
      await mkdir(join(home, ".holyagent"), { recursive: true })
      await mkdir(project)
      await writeFile(
        join(home, ".holyagent", "config.json"),
        JSON.stringify({ pi: { enable: true } }),
      )
      const build = async (role: string) => {
        const env = { ...process.env, HOME: home, HOLYAGENT_HOME: home }
        const services = await createAgentSessionServices({
          cwd: project,
          agentDir: join(cwd, role),
          extensionFlagValues: new Map<string, string | boolean>([
            [NATIVE_ROOT_FLAG, true],
            [ROLE_FLAG, role],
          ]),
          resourceLoaderOptions: {
            noSkills: true,
            noPromptTemplates: true,
            noThemes: true,
            noContextFiles: true,
            extensionFactories: [
              { name: "holyagent", factory: createExtension({ packageRoot: cwd, env }) },
            ],
          },
        })
        const { session } = await createAgentSessionFromServices({
          services,
          sessionManager: SessionManager.inMemory(project),
        })
        await session.bindExtensions({ onError: () => {} })
        return session
      }
      const root = await build("root")
      const specialist = await build("specialist")
      try {
        expect(root.getActiveToolNames()).toContain("wait_for_agents")
        expect(root.getCallableToolNames()).toContain("holyagent_intent_create")
        expect(specialist.getActiveToolNames()).not.toContain("wait_for_agents")
        for (const name of ["wait_for_agents", "holyagent_intent_create"]) {
          expect(specialist.getCallableToolNames()).not.toContain(name)
          expect(specialist.getToolDefinition(name)).toBeUndefined()
        }

        const wait = root.getToolDefinition("wait_for_agents")
        const create = root.getToolDefinition("holyagent_intent_create")
        if (wait === undefined || create === undefined) throw new Error("root tools unavailable")
        const callContext = { cwd: project } as never
        const native = await create.execute(
          "create",
          { objective: "SDK native role fixture" },
          undefined,
          undefined,
          callContext,
        )
        const block = native.content[0]
        if (block?.type !== "text") throw new Error("native tool produced no text")
        expect(native.isError).toBeUndefined()
        expect(native.details).toMatchObject({
          ok: true,
          data: { objective: "SDK native role fixture" },
        })
        expect(block.text).toContain("objective: SDK native role fixture")
        expect(native.details).toEqual({ ok: true, data: decodeRecord(block.text) })

        // The same installed extension may still have stale registered callbacks when its
        // effective role changes. Neither native operation may run through those references.
        root.setSessionName("default-reader#12345678")
        const deniedWait = await wait.execute(
          "stale-wait",
          { timeout_ms: 1 },
          undefined,
          undefined,
          callContext,
        )
        expect(deniedWait.details).toMatchObject({
          reason: "unavailable",
          detail: "root capability or enabled Pi configuration is unavailable",
        })
        const deniedCreate = await create.execute(
          "stale-create",
          { objective: "must never be written" },
          undefined,
          undefined,
          callContext,
        )
        expect(deniedCreate.isError).toBe(true)
        await root.reload()
        expect(root.getActiveToolNames()).not.toContain("wait_for_agents")
        expect(root.getCallableToolNames()).not.toContain("holyagent_intent_create")

        root.setSessionName("restored root")
        await root.reload()
        expect(root.getActiveToolNames()).toContain("wait_for_agents")
        expect(root.getCallableToolNames()).toContain("holyagent_intent_create")
        const list = root.getToolDefinition("holyagent_intent_list")
        const listed = await list?.execute("list", {}, undefined, undefined, callContext)
        expect(JSON.stringify(listed?.details)).toContain("SDK native role fixture")
        expect(JSON.stringify(listed?.details)).not.toContain("must never be written")
      } finally {
        specialist.dispose()
        root.dispose()
      }
    } finally {
      await rm(cwd, { recursive: true, force: true })
    }
  }, 15000)

  test("Node bundle executes direct and codemode tools without spawning the CLI", async () => {
    const local = await mkdtemp(join(tmpdir(), "holyagent-native-node-host-"))
    const project = await mkdtemp(join(tmpdir(), "holyagent-native-node-project-"))
    try {
      assertOutsideGit(local)
      assertOutsideGit(project)
      for (const peer of [
        "@holyagent/core",
        "@earendil-works/pi-coding-agent",
        "effect",
        "typebox",
      ]) {
        const directory = join(local, "node_modules", peer)
        await mkdir(directory, { recursive: true })
        await writeFile(
          join(directory, "package.json"),
          JSON.stringify({ type: "module", exports: "./index.js" }),
        )
        const target = pathToFileURL(Bun.resolveSync(peer, import.meta.dir)).href
        await writeFile(join(directory, "index.js"), `export * from ${JSON.stringify(target)}\n`)
      }
      const runner = join(local, "fixture.mjs")
      await copyFile(join(import.meta.dir, "node-native-fixture.mjs"), runner)
      const built = await Bun.build({
        entrypoints: [fileURLToPath(new URL("../src/native-tools.ts", import.meta.url))],
        target: "node",
        format: "esm",
        external: ["@earendil-works/pi-coding-agent"],
      })
      if (!built.success || built.outputs[0] === undefined)
        throw new Error(JSON.stringify(built.logs))
      const bundle = join(local, "native.mjs")
      await writeFile(bundle, await built.outputs[0].text())
      const result = spawnSync("node", [runner, bundle, project], {
        encoding: "utf8",
        env: { ...process.env, HOME: project, HOLYAGENT_HOME: project },
      })
      if (result.status !== 0) throw new Error(result.stderr || result.stdout)
      expect(result.status).toBe(0)
      expect(result.stderr).toBe("")
      expect(result.stdout).toContain("only Git subprocesses spawned")
    } finally {
      await rm(project, { recursive: true, force: true })
      await rm(local, { recursive: true, force: true })
    }
  }, 20000)
})
