import { afterEach, describe, expect, test } from "bun:test"
import { existsSync } from "node:fs"
import { mkdir, mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"

import { Effect } from "effect"

import { BASE_AGENTS } from "../../../core/src/domain/route.ts"
import { agyUserTarget } from "../../../core/src/setup/agy-folders.ts"
import { Shell } from "../../../core/src/setup/shell.ts"
import { AGENT_COMMANDS } from "../../../runtime/src/cli/agent-commands.ts"
import { AGY_SESSION_START, agySessionContext } from "../../../runtime/src/cli/agy-session-hook.ts"
import { cliHost } from "../../../runtime/src/cli/config.ts"
import { AGY_SKILL_BYTES, agyPluginFiles, fitSkill } from "../../../runtime/src/setup/agy/assets.ts"
import { AGY_ROOT_TEXT } from "../../../runtime/src/setup/agy/instructions.ts"
import {
  AGY_COMMAND_RULE,
  AGY_RECEIPT,
  checkAgy,
  setupAgy,
  undoAgy,
} from "../../../runtime/src/setup/agy/setup.ts"
import { hostInstructions } from "../../../runtime/src/setup/instructions.ts"

const files = agyPluginFiles("1.2.3")
const text = (path: string): string => {
  const found = files.find((file) => file.path === path)
  if (found === undefined) throw new Error(`the plugin has no ${path}`)
  return found.content
}

const homes: Array<string> = []
afterEach(async () => {
  for (const home of homes.splice(0)) await rm(home, { recursive: true, force: true })
})

/** A temporary home and the environment that points every folder of setup into it. */
const machine = async () => {
  const home = await mkdtemp(join(tmpdir(), "holyagent-agy-"))
  homes.push(home)
  const env = { HOME: home, USERPROFILE: home, PATH: join(home, "bin") }
  const account = join(home, ".t3", "userdata", "providers", "antigravity", "ab".repeat(32))
  return { env, folder: agyUserTarget(env).folder, account }
}

describe("the packed instructions", () => {
  test("give back every Codex and agy file byte for byte", async () => {
    const folder = join(import.meta.dir, "../../../runtime/src/setup")
    for (const host of ["agy", "codex"] as const)
      for (const name of ["root", ...BASE_AGENTS.map((agent) => agent.name)])
        expect(hostInstructions(host, name), `${host} ${name}`).toBe(
          await Bun.file(join(folder, host, "instructions", `${name}.md`)).text(),
        )
  })

  test("have no text for a name no host has", () => {
    expect(() => hostInstructions("agy", "worker-implementation")).toThrow("no agy instructions")
  })
})

describe("the Antigravity plugin", () => {
  test("holds the root, the ten base agents and the hook, and no agent of a role", () => {
    const agents = files.filter(({ path }) => path.startsWith("agents/")).map(({ path }) => path)
    expect(agents.toSorted()).toEqual(
      [
        "agents/holyagent.md",
        ...BASE_AGENTS.map(({ name }) => `agents/holyagent-${name}.md`),
      ].toSorted(),
    )
    expect(JSON.parse(text("plugin.json"))).toMatchObject({ name: "holyagent", version: "1.2.3" })
    const command = `holyagent-cli ${AGY_SESSION_START.path.join(" ")}`
    expect(JSON.parse(text("hooks.json")).holyagent.SessionStart).toEqual([
      { type: "command", command },
    ])
    expect(AGENT_COMMANDS).toContain(AGY_SESSION_START)
  })

  test("gives the edit tools to the kinds that edit, and lets only the root ask or launch", () => {
    for (const { name, kind } of BASE_AGENTS) {
      const agent = text(`agents/holyagent-${name}.md`)
      const edits = kind === "writer" || kind === "visual"
      for (const tool of ["write_file", "edit_file"])
        expect(agent.includes(`  - ${tool}\n`), `${name} ${tool}`).toBe(edits)
      // Its brief comes through a command.
      expect(agent, name).toContain("  - run_command\n")
      expect(agent).not.toMatch(/ {2}- (?:ask_question|invoke_subagent)\n/)
      expect(agent).toContain("mainAgent: false\nsubagent: true\n")
    }
    const root = text("agents/holyagent.md")
    expect(root).toContain("  - ask_question\n  - invoke_subagent\n")
    expect(root).toContain("mainAgent: true\nsubagent: false\n")
    // agy 1.6.4 refuses to start an agent that lists it.
    expect(root).not.toContain("- swarm\n")
  })

  test("runs the light and default agents on pro and the heavy ones on the root's model, which the user picks", () => {
    const model = (name: string) => /^model: (.+)$/m.exec(text(`agents/${name}.md`))?.[1]
    expect(model("holyagent")).toBe("inherit")
    for (const { name, tier } of BASE_AGENTS)
      expect(model(`holyagent-${name}`), name).toBe(tier === "heavy" ? "inherit" : "pro")
  })

  test("names no tool of another host in the text of an agent", () => {
    for (const { path, content } of files.filter((file) => file.path.startsWith("agents/")))
      expect({
        path,
        found: content.match(
          /`(?:ask_user_question|spawn_agent|AskUserQuestion|codemode|web_search)`/g,
        ),
      }).toEqual({ path, found: null })
  })

  test("keeps every skill within what agy loads, with the rest in a file the skill names", () => {
    for (const { path, content } of files.filter((file) => file.path.endsWith("/SKILL.md")))
      expect({ path, fits: Buffer.byteLength(content) <= AGY_SKILL_BYTES }).toEqual({
        path,
        fits: true,
      })
    const long = {
      path: "skills/x/SKILL.md",
      content: `---\nname: x\n---\n\n## One\n\n${"a".repeat(20_000)}\n\n## Two\n\n${"b".repeat(20_000)}\n`,
    }
    const [first, rest] = fitSkill(long)
    expect(first?.content).toContain("Read `references/continued.md`")
    expect(first?.content).not.toContain("## Two")
    expect(rest?.path).toBe("skills/x/references/continued.md")
    expect(rest?.content.startsWith("## Two\n")).toBe(true)
  })

  test("fits every file but the root's in one read, and the names and descriptions in half of what agy shares out", () => {
    const pages = files.filter(({ path }) => path.endsWith(".md"))
    const root = "agents/holyagent.md"
    const long = pages.filter(
      ({ path, content }) =>
        Buffer.byteLength(content) > 46_080 * (path === root ? 2 : 1) ||
        content.split("\n").length > 800,
    )
    expect(long.map(({ path }) => path)).toEqual([])
    const listed = pages.filter(({ path }) => /^agents\/|\/SKILL\.md$/.test(path))
    const letters = listed.map(
      ({ path, content }) => path.length + (/^description:.*$/m.exec(content)?.[0].length ?? 0),
    )
    // About four letters a token, of the 20,000 tokens the user's own skills and tools share.
    expect(letters.reduce((sum, count) => sum + count, 0) / 4).toBeLessThan(10_000)
  })
})

describe("the start of an agy conversation", () => {
  const plugin = { PLUGIN_ROOT: "/home/me/.gemini/config/plugins/holyagent" }

  test("sends the main thread of a terminal to the root's file", () => {
    const context = agySessionContext(plugin).join("")
    expect(context).toContain(`\`${join(plugin.PLUGIN_ROOT, "agents", "holyagent.md")}\``)
    expect(context).not.toContain("T3 Code")
  })

  test("gives a specialist nothing, in a terminal or a thread", () => {
    const payload = JSON.stringify({ conversationId: "a", rootConversationId: "b", cwd: "/" })
    const thread = { ...plugin, T3CODE_THREAD_ID: "t", T3_ACP_MCP_ENDPOINT: "http://127.0.0.1:1" }
    expect(agySessionContext(plugin, payload)).toEqual([])
    expect(agySessionContext(thread, payload, "# Root")).toEqual([])
    const main = JSON.stringify({ conversationId: "a", rootConversationId: "a" })
    expect(agySessionContext(plugin, main).join("")).toContain("HolyAgent is installed")
  })

  test("gives a thread the root's rules themselves, or the line when the file is not there", () => {
    const thread = { ...plugin, T3CODE_THREAD_ID: "t", T3_ACP_MCP_ENDPOINT: "http://127.0.0.1:1" }
    const whole = agySessionContext(thread, "", "# Root").join("")
    expect(whole).toContain("# Root")
    expect(whole).not.toContain("read_file")
    expect(agySessionContext(thread).join("")).toContain("your first tool call")
  })

  test("gives a thread every section in messages agy does not cut, the T3 Code rules first", () => {
    const thread = { ...plugin, T3CODE_THREAD_ID: "t", T3_ACP_MCP_ENDPOINT: "http://127.0.0.1:1" }
    const sent = agySessionContext(thread, "", AGY_ROOT_TEXT.trim())
    // agy 1.6.4 left 48,918 characters of a longer message.
    expect(Math.max(...sent.map((message) => Buffer.byteLength(message)))).toBeLessThan(48_000)
    expect(sent[0]).toContain("## In T3 Code")
    const lines = (text: string) => text.split("\n").filter((line) => line !== "")
    expect(lines(sent.join("\n"))).toEqual(expect.arrayContaining(lines(AGY_ROOT_TEXT)))
  })

  test("adds the T3 Code rules in a thread, not in a terminal T3 Code opened", () => {
    const terminal = { ...plugin, T3CODE_THREAD_ID: "t" }
    expect(agySessionContext(terminal).join("")).not.toContain("## In T3 Code")
    const inThread = { ...terminal, T3_ACP_MCP_ENDPOINT: "http://127.0.0.1:1" }
    const thread = agySessionContext(inThread).join("")
    expect(thread).toContain("## In T3 Code")
    expect(thread).toContain("Launch them with `invoke_subagent`")
  })

  test("names agy as the host of the CLI inside its conversation, unless another host says so", () => {
    const inside = { ANTIGRAVITY_CONVERSATION_ID: "c" }
    expect(cliHost(inside)).toBe("agy")
    expect(cliHost({ ...inside, HOLYAGENT_HOST: "codex" })).toBe("codex")
    expect(cliHost({ ...inside, HOLYAGENT_HOST: "pi" })).toBe("pi")
    expect(cliHost({})).toBe("pi")
  })
})

describe("setup agy", () => {
  const setup = (env: Record<string, string>, options = {}) =>
    Effect.runPromise(setupAgy(env, { dryRun: false, t3Code: false, ...options }))
  const doctor = (env: Record<string, string>) =>
    Effect.runPromise(checkAgy(env).pipe(Effect.provide(Shell.live(env))))

  test("previews without writing, installs once and undoes what it wrote", async () => {
    const { env, folder } = await machine()
    expect((await setup(env, { dryRun: true })).lines[0]).toStartWith("+ Antigravity plugin")
    expect(existsSync(folder)).toBe(false)

    await setup(env)
    expect(await Bun.file(join(folder, "agents/holyagent.md")).exists()).toBe(true)
    expect((await setup(env)).lines[0]).toStartWith("= Antigravity plugin")
    expect(await doctor(env)).toEqual([`ok   Antigravity plugin: ${folder}`])

    await Effect.runPromise(undoAgy(env, false))
    // The folder of plugins too, which setup made.
    expect(existsSync(dirname(folder))).toBe(false)
    expect(await doctor(env)).toEqual([])
  })

  test("keeps a file the user changed through an update and an undo", async () => {
    const { env, folder } = await machine()
    await setup(env)
    const mine = join(folder, "agents/holyagent.md")
    await Bun.write(mine, "mine")
    expect((await setup(env)).lines).toContainEqual(expect.stringContaining(`kept ${mine}`))
    const undone = await Effect.runPromise(undoAgy(env, false))
    expect(undone.lines).toContainEqual(expect.stringContaining(`kept ${mine}`))
    expect(await Bun.file(mine).text()).toBe("mine")
    expect(existsSync(join(folder, "plugin.json"))).toBe(false)
  })

  test("updates an older copy, which doctor fails, and drops the files it no longer ships", async () => {
    const { env, folder } = await machine()
    await setup(env)
    const receipt = Bun.file(join(folder, AGY_RECEIPT))
    const record = await receipt.json()
    const old = "agents/old.md"
    await Bun.write(join(folder, old), "old")
    record.files[old] = new Bun.CryptoHasher("sha256").update("old").digest("hex")
    await Bun.write(receipt, JSON.stringify(record))
    expect((await doctor(env))[0]).toStartWith("FAIL Antigravity plugin")
    await setup(env)
    expect(existsSync(join(folder, old))).toBe(false)
    expect((await doctor(env))[0]).toStartWith("ok ")
  })

  test("leaves a plugin it did not write alone", async () => {
    const { env, folder } = await machine()
    await Bun.write(join(folder, "plugin.json"), "{}")
    const failure = await Effect.runPromise(
      Effect.flip(setupAgy(env, { dryRun: false, t3Code: false })),
    )
    expect(String(failure)).toContain("setup did not write")
    expect(await Bun.file(join(folder, "plugin.json")).text()).toBe("{}")
  })

  test("reaches T3 Code's own folder only when the user chose it, then keeps it up to date", async () => {
    const { env, account } = await machine()
    await mkdir(account, { recursive: true })
    const plugin = join(account, "config", "plugins", "holyagent", "plugin.json")
    expect((await setup(env)).lines).toContainEqual(expect.stringContaining("--t3-code true"))
    expect(existsSync(plugin)).toBe(false)

    await setup(env, { t3Code: true })
    expect(existsSync(plugin)).toBe(true)
    await rm(plugin)
    await setup(env)
    expect(existsSync(plugin)).toBe(true)
    await Effect.runPromise(undoAgy(env, false))
    expect(existsSync(dirname(plugin))).toBe(false)
  })

  test("names the permission rule it leaves to the user until the user has it", async () => {
    const { env } = await machine()
    expect((await setup(env)).lines.join("\n")).toContain(AGY_COMMAND_RULE)
    await Bun.write(
      join(env.HOME, ".gemini/antigravity-cli/settings.json"),
      JSON.stringify({ permissions: { allow: [AGY_COMMAND_RULE] } }),
    )
    expect((await setup(env)).lines.join("\n")).not.toContain(AGY_COMMAND_RULE)
  })
})
