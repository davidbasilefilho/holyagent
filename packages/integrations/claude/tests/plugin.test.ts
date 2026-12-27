import { describe, expect, test } from "bun:test"
import { existsSync, readdirSync, readFileSync } from "node:fs"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { $ } from "bun"

import { Dimension } from "../../../core/src/domain/assignment.ts"
import { methodLine, ROLE_METHODS } from "../../../core/src/domain/methods.ts"
import {
  type AgentKind,
  agentsFor,
  BASE_AGENTS,
  baseAgentNamed,
  type RoleTask,
  routeFor,
  ROUTES,
  TIER_MODELS,
  ROOT_EFFORTS,
} from "../../../core/src/domain/route.ts"
import { CHILD_TOOL_MATCHER } from "../../../runtime/src/cli/cloud-children.ts"
import { REQUIREMENT_COVERAGE } from "../../../runtime/src/instructions/coverage.ts"
import {
  DESIGN_SKILLS,
  OWNED_SKILLS,
  SKILL_CATEGORIES,
} from "../../../runtime/src/instructions/skills.ts"
import { readFamily } from "../../../runtime/tests/family-files.ts"
import { build } from "../build.ts"
import { CONDITIONAL_SECTIONS, INSPECTION_SECTION } from "../src/agents.ts"
import { CLAUDE_FAMILY, familyOfModel, ROOT_PLUGIN_DIRECTORY } from "../src/files.ts"
import { generate, MARKETPLACE_PATH } from "../src/generate.ts"
import { field, freshPlugin, PLUGIN, ROOT } from "./built.ts"
import { isExecutable } from "./host.ts"
import "../../../runtime/tests/fixtures.ts"

const read = (...path: Array<string>) => readFileSync(join(ROOT, ...path), "utf8")
/** A text source of the family the root, the skills and the heavier agents are built from. */
const sourceText = (...path: Array<string>) => readFamily(CLAUDE_FAMILY, path.join("/"))
/** Owned skills in the generated plugin. */
const SKILLS = OWNED_SKILLS.map(({ name }) => name).toSorted()

/** Every specialist file of the plugin: the ten base agents. */
const SPECIALISTS = BASE_AGENTS.map(({ name }) => name)
/** The base agents a role may launch as; the role's own name is Pi's and Codex's. */
const launchable = (roleTask: RoleTask): ReadonlyArray<string> =>
  agentsFor(routeFor(roleTask), undefined).filter((name) => baseAgentNamed(name) !== undefined)
/** The tier of a specialist file. */
const tierOfAgent = (name: string) => baseAgentNamed(name)?.tier ?? "default"
/** The instruction family of a specialist file: that of the model its tier runs. */
const familyOfAgent = (name: string) => familyOfModel(TIER_MODELS[tierOfAgent(name)])

/** The kinds of agent that edit files: the writers and the visual agents. */
const WRITING_KINDS: ReadonlyArray<AgentKind> = ["writer", "visual"]
/** The kinds of agent that drive a browser or the screen: the visual agents and the inspectors. */
const INSPECTING_KINDS: ReadonlyArray<AgentKind> = ["visual", "inspector"]
/**
 * What a specialist file can do, which decides the conditional sections of its prompt. It judges
 * code unless it is the light reader, which explores, looks up and validates, or an inspector,
 * which judges a render.
 */
const shapeOf = (name: string) => {
  const kind = baseAgentNamed(name)?.kind ?? "reader"
  return {
    writes: WRITING_KINDS.includes(kind),
    judges: name !== "light-reader" && kind !== "inspector",
    inspects: INSPECTING_KINDS.includes(kind),
  }
}

const generated = await generate()
const agent = (name: string) => generated.find((file) => file.path.endsWith(`agents/${name}.md`))
/** An owned skill as the plugin ships it: a native skill below the plugin's `skills/` folder. */
const ownedSkill = (name: string) =>
  generated.find((file) => file.path === `${ROOT_PLUGIN_DIRECTORY}/skills/${name}/SKILL.md`)
const frontmatter = (text: string) => text.split("\n---\n")[0] ?? ""
/** The tools an agent's frontmatter lists under `key`, found by the agent file's path. */
const toolList = (path: string, key: "tools" | "disallowedTools"): ReadonlyArray<string> =>
  (field(generated.find((file) => file.path.endsWith(path))?.content ?? "", key) ?? "")
    .split(", ")
    .filter(Boolean)
/** The tools an agent's `disallowedTools` line lists, found by the agent file's path. */
const deniedTools = (path: string): ReadonlyArray<string> => toolList(path, "disallowedTools")
/** The tools an agent's `tools` allowlist names, found by the agent file's path. */
const allowedTools = (path: string): ReadonlyArray<string> => toolList(path, "tools")
/** Whether the agent at `path` cannot use the built-in `tool`, by its allowlist or its denylist. */
const withholds = (path: string, tool: string): boolean =>
  allowedTools(path).length > 0
    ? !allowedTools(path).includes(tool)
    : deniedTools(path).includes(tool)

describe("the build of the plugin", () => {
  test("the agent CLI finds its chunks beside itself in a copied plugin, the Codex cloud setup included", async () => {
    const scripts = join(await freshPlugin(), "scripts")
    const copy = await mkdtemp(join(tmpdir(), "holyagent-agent-chunks-"))
    try {
      await $`cp -R ${scripts} ${join(copy, "scripts")}`.quiet()
      const run = async (...args: Array<string>) => {
        const result =
          await $`${process.execPath} --no-env-file ${join(copy, "scripts", "holyagent-cli.js")} ${args}`
            .cwd(copy)
            .env({ PATH: process.env["PATH"] ?? "", HOME: copy, CODEX_HOME: join(copy, "codex") })
            .quiet()
            .nothrow()
        return {
          stdout: result.stdout.toString(),
          stderr: result.stderr.toString(),
          code: result.exitCode,
        }
      }
      const help = await run("--help")
      expect(help.code).toBe(0)
      expect(help.stdout).toContain("setup codex cloud")
      const apply = await run("setup", "codex", "cloud", "--apply", "--dry-run")
      expect({ code: apply.code, stderr: apply.stderr }).toEqual({ code: 0, stderr: "" })
      expect(apply.stdout).toContain("status: preview")
    } finally {
      await rm(copy, { recursive: true, force: true })
    }
  })

  test("writes every generated file and removes any other file of the plugin", async () => {
    const root = await mkdtemp(join(tmpdir(), "holyagent-keep-"))
    const stale = join(root, ROOT_PLUGIN_DIRECTORY, "scripts", "stale.txt")
    await Bun.write(stale, "old")
    await build(root)
    expect(await Bun.file(stale).exists()).toBe(false)
    for (const { path, content } of generated)
      expect({ path, text: await Bun.file(join(root, path)).text() }).toEqual({
        path,
        text: content,
      })
    await rm(root, { recursive: true, force: true })
  })

  test("the plugin has no top-level bin folder, which claude.ai refuses", () => {
    expect(readdirSync(PLUGIN)).not.toContain("bin")
    expect(
      generated.filter((file) => file.path.startsWith(`${ROOT_PLUGIN_DIRECTORY}/bin/`)),
    ).toEqual([])
  })

  test("the wrappers are the only executables", async () => {
    for (const name of ["holyagent", "holyagent-cli"])
      expect(await isExecutable(join(PLUGIN, "scripts", name))).toBe(true)
    expect(generated.filter((file) => file.executable).map((file) => file.path)).toEqual([
      "packages/integrations/claude/dist/holyagent/scripts/holyagent",
      "packages/integrations/claude/dist/holyagent/scripts/holyagent-cli",
    ])
  })

  test("the bundled agent CLI keeps the Claude host when a parent supplied the Pi host", async () => {
    const plugin = await freshPlugin()
    const executable = join(plugin, "scripts/holyagent-cli.js")
    const bunfig = join(plugin, "scripts/empty-bunfig.toml")
    const result = await $`bun --no-env-file --config=${bunfig} ${executable} vcs identity --help`
      .env({ ...process.env, HOLYAGENT_HOST: "pi" })
      .quiet()
      .nothrow()
    expect(result.exitCode).toBe(0)
    expect(result.text()).toContain("vcs identity --name")
    expect(result.stderr.toString()).toBe("")
  })

  test("every bundle and chunk that finds the empty bunfig beside itself has one there", () => {
    // A bundle resolves `empty-bunfig.toml` in its own folder (import.meta.url), so a chunk in
    // `scripts/chunks/` needs its own copy or `bun add -g` gets a missing --config.
    const dists = [
      "packages/integrations/claude/dist/holyagent/scripts",
      "packages/integrations/pi/dist/scripts",
    ]
    const missing: string[] = []
    let found = 0
    for (const dist of dists)
      for (const file of readdirSync(join(ROOT, dist), { recursive: true }).map(String)) {
        if (!file.endsWith(".js")) continue
        if (!/import\.meta\.url\)\), "empty-bunfig\.toml"\)/.test(read(dist, file))) continue
        found += 1
        if (!existsSync(join(ROOT, dist, file, "..", "empty-bunfig.toml")))
          missing.push(`${dist}/${file}`)
      }
    expect(found).toBeGreaterThan(0)
    expect(missing).toEqual([])
  })
})

describe("the marketplace", () => {
  test("each entry names the folder of its plugin and no version, which would hold people on a channel at the copy they have", () => {
    const { plugins } = JSON.parse(read(MARKETPLACE_PATH)) as {
      plugins: ReadonlyArray<{ name: string; source: string }>
    }
    expect(plugins.map(({ name }) => name)).toEqual([
      "holyagent",
      ...SKILL_CATEGORIES.map(({ name }) => name),
    ])
    for (const plugin of plugins) {
      expect(plugin).not.toHaveProperty("version")
      const manifest = JSON.parse(read(plugin.source, ".claude-plugin/plugin.json")) as object
      expect(manifest).toMatchObject({ name: plugin.name })
      expect(manifest).not.toHaveProperty("version")
    }
  })
})

test("the cloud-child hook runs only for the session tools of the cloud server", () => {
  const matcher = new RegExp(CHILD_TOOL_MATCHER)
  for (const tool of ["create_session", "archive_session", "get_session", "list_sessions"])
    expect(matcher.test(`mcp__claude-code-remote__${tool}`)).toBe(true)
  for (const tool of ["send_message", "mcp__other__create_session", "create_session"])
    expect(matcher.test(tool)).toBe(false)
})

describe("the setup skill", () => {
  const command = generated.find(
    (file) => file.path === `${ROOT_PLUGIN_DIRECTORY}/skills/setup/SKILL.md`,
  )
  const text = command?.content ?? ""

  test("it pre-authorizes only the setup and doctor invocations of the plugin's own CLI, and runs it on the empty bunfig", () => {
    const allowed = (field(text, "allowed-tools") ?? "").split(", ")
    expect(allowed).toHaveLength(2)
    expect(allowed[0]).toMatch(/^Bash\(bun [^)]*holyagent\.js\*? setup\*\)$/)
    expect(allowed[1]).toMatch(/^Bash\(bun [^)]*holyagent\.js\*? doctor\*\)$/)
    expect(text).toContain('"${CLAUDE_PLUGIN_ROOT}/scripts/holyagent.js" setup $ARGUMENTS')
    expect(text).toContain('--config="${CLAUDE_PLUGIN_ROOT}/scripts/empty-bunfig.toml"')
  })
})

describe("agents", () => {
  test("no agent name or reference has a dot or an uppercase letter, and each is a base agent or a skill", () => {
    const references = generated
      .filter((file) => !file.path.includes("/scripts/"))
      .flatMap((file) => file.content.match(/holyagent:[A-Za-z0-9._-]+/g) ?? [])
      .map((reference) => reference.slice("holyagent:".length))
    const known = new Set([...SPECIALISTS, ...SKILLS])
    for (const name of [...references, ...SPECIALISTS]) {
      expect(name).toMatch(/^[a-z]+(?:-[a-z]+)*$/)
      expect(known.has(name)).toBe(true)
    }
  })

  test("every requirement reaches the agents of the section that carries it", () => {
    const coverage = REQUIREMENT_COVERAGE[CLAUDE_FAMILY]
    for (const [id, entry] of Object.entries(coverage)) {
      // A requirement that code or documentation carries has no section to reach agents; the
      // runtime tests check that file.
      if ("carriedBy" in entry) continue
      const { section, phrase } = entry
      const conditional = CONDITIONAL_SECTIONS.find(({ file }) => section === `specialist/${file}`)
      if (section === "design-core/core.md") {
        for (const name of DESIGN_SKILLS) {
          const skill = ownedSkill(name)
          expect({ id, name, reaches: skill?.content.includes(phrase) }).toEqual({
            id,
            name,
            reaches: true,
          })
        }
        continue
      }
      if (section.startsWith("skills/")) {
        const skill = generated.find((file) => file.path === `${ROOT_PLUGIN_DIRECTORY}/${section}`)
        expect({ id, skill: skill?.content.includes(phrase) }).toEqual({ id, skill: true })
        continue
      }
      // The materiality definition is embedded where the inspection rules are, so it reaches the
      // roles that get them.
      const inspection = CONDITIONAL_SECTIONS.find(({ file }) => file === INSPECTION_SECTION)
      const reached = section.startsWith("root/")
        ? ["holyagent"]
        : section === "shared/materiality.md"
          ? SPECIALISTS.filter((name) => inspection?.applies(shapeOf(name)))
          : section.startsWith("shared/")
            ? ["holyagent", ...SPECIALISTS]
            : SPECIALISTS.filter((name) => conditional?.applies(shapeOf(name)) ?? true)
      for (const name of reached) {
        const family = name === "holyagent" ? CLAUDE_FAMILY : familyOfAgent(name)
        const words = REQUIREMENT_COVERAGE[family][id]?.phrase ?? phrase
        expect({ id, name, reaches: agent(name)?.content.includes(words) }).toEqual({
          id,
          name,
          reaches: true,
        })
      }
    }
  })

  test("the base agents leave the background and the cache lifetime to the launch and the user", () => {
    for (const name of SPECIALISTS) {
      // The field would win over `run_in_background: false`, which a T3 Code thread needs.
      const header = frontmatter(agent(name)?.content ?? "")
      expect(header).not.toContain("background:")
      // The cache lifetime is the user's `subagentPromptCacheTtl`, which setup defaults to 5 minutes.
      expect(header).not.toContain("cacheTtl")
    }
  })

  // Every agent names its tools in an allowlist, which is all that keeps a reader from writing.
  test("each agent has the tools of its kind only, and none starts agents, runs workflows or messages", () => {
    const visual = ["mcp__t3-code__*", "mcp__computer-use__*"]
    for (const { name, kind } of BASE_AGENTS) {
      const tools = allowedTools(`agents/${name}.md`)
      const has = (...wanted: ReadonlyArray<string>) => wanted.every((tool) => tools.includes(tool))
      expect({
        name,
        edits: has("Write", "Edit"),
        runs: has("Bash"),
        inspects: has("ToolSearch", ...visual),
        reads: has("Read", "Skill"),
        other: tools.filter((tool) =>
          ["NotebookEdit", "Agent", "Workflow", "SendMessage"].includes(tool),
        ),
      }).toEqual({
        name,
        edits: WRITING_KINDS.includes(kind),
        runs: kind !== "inspector",
        inspects: INSPECTING_KINDS.includes(kind),
        reads: true,
        other: [],
      })
      if (!WRITING_KINDS.includes(kind)) expect(tools).not.toContainAnyValues(["Write", "Edit"])
    }
  })

  test("the root runs on opus at the effort setup writes for it", () => {
    const root = agent("holyagent")?.content ?? ""
    expect(field(root, "model")).toBe("opus")
    expect(field(root, "effort")).toBe(ROOT_EFFORTS["claude-opus-5-6"])
  })

  test("no read-only role may launch as an agent that can edit files, and every writing role may", () => {
    for (const route of ROUTES)
      for (const name of launchable(route.roleTask)) {
        const edits = ["Write", "Edit", "NotebookEdit"].some(
          (tool) => !withholds(`agents/${name}.md`, tool),
        )
        expect({ role: route.roleTask, name, edits }).toEqual({
          role: route.roleTask,
          name,
          edits: route.mutability === "ScopedWrite",
        })
      }
  })

  test("a method reaches the specialist by path, for files the plugin ships", async () => {
    const folder = join(await freshPlugin(), "skills", "methods", "references")
    for (const { roleTask } of ROUTES) {
      const { always = [], when = [] } = ROLE_METHODS[roleTask]
      const line = methodLine(roleTask, folder)
      const named = [...always, ...when.map(({ file }) => file)]
      expect({ roleTask, line: line !== undefined }).toEqual({ roleTask, line: named.length > 0 })
      for (const file of named) {
        const path = join(folder, `${file}.md`)
        expect({ path, shipped: existsSync(path) }).toEqual({ path, shipped: true })
        expect(line).toContain(path)
      }
    }
  })

  test("the mergeability table names exactly the dimensions the runtime stores", () => {
    const table = sourceText("specialist", "merge-ready.md")
      .split("\n")
      .filter((line) => line.startsWith("| ") && !line.startsWith("| Dimension"))
      .map((line) => line.split("|")[1]?.trim() ?? "")
      .filter((name) => /^[a-z][a-z-]*$/.test(name))
    expect(table).toEqual([...Dimension.literals])
  })
})
