import { describe, expect, test } from "bun:test"
import { existsSync, readdirSync, readFileSync } from "node:fs"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, normalize } from "node:path"

import { $ } from "bun"
import { Effect } from "effect"

import { LOCKFILE, VERSION_COPIES } from "../../../../scripts/bump-version.ts"
import { Dimension } from "../../../core/src/domain/assignment.ts"
import { methodLine, ROLE_METHODS } from "../../../core/src/domain/methods.ts"
import { toPosix } from "../../../core/src/domain/paths.ts"
import {
  type AgentKind,
  agentsFor,
  BASE_AGENT_ALIASES,
  BASE_AGENTS,
  baseAgentNamed,
  type RoleTask,
  routeFor,
  ROUTES,
  TIER_MODELS,
} from "../../../core/src/domain/route.ts"
import { PLUGIN_VERSION_FILE } from "../../../core/src/setup/plugin-copy.ts"
import { CLOUD_SETUP_COMMAND, ROOT_EFFORTS } from "../../../core/src/setup/settings.ts"
import { CHILD_TOOL_MATCHER } from "../../../runtime/src/cli/cloud-children.ts"
import { ROOT_CORE_FILES } from "../../../runtime/src/instructions/claude-5.5/root-core.ts"
import { ROOT_CORE } from "../../../runtime/src/instructions/claude-5.6/root-core.ts"
import { REQUIREMENT_COVERAGE } from "../../../runtime/src/instructions/coverage.ts"
import { parseRequirements } from "../../../runtime/src/instructions/requirements.ts"
import {
  DESIGN_SKILLS,
  embedMateriality,
  OWNED_SKILLS,
  SKILL_CATEGORIES,
} from "../../../runtime/src/instructions/skills.ts"
import { familyPaths, readFamily } from "../../../runtime/tests/family-files.ts"
import {
  HILLCLIMB_REFERENCES,
  METHODS_REFERENCES,
  ORCHESTRATION_REFERENCES,
} from "../../../runtime/tests/fixtures.ts"
import { build } from "../build.ts"
import packageJson from "../package.json" with { type: "json" }
import {
  BUILTIN_TOOLS,
  CLAUDE_SKILLS,
  CONDITIONAL_SECTIONS,
  HISTORY_RULES_FILE,
  INSPECTION_SECTION,
  MATERIALITY_FILE,
  ROOT_SECTIONS,
  SPECIALIST_SECTIONS,
} from "../src/agents.ts"
import { CLAUDE_FAMILY, familyOfModel, ROOT_PLUGIN_DIRECTORY } from "../src/files.ts"
import {
  generate,
  GENERATED_PATHS,
  MARKETPLACE_PATH,
  pluginDirectory,
  withHostAudit,
} from "../src/generate.ts"
import { field, freshPlugin, PLUGIN, ROOT } from "./built.ts"
import { hostMatches, isExecutable } from "./host.ts"
import "../../../runtime/tests/fixtures.ts"

const read = (...path: Array<string>) => readFileSync(join(ROOT, ...path), "utf8")
/** A text source of the family the root, the skills and the heavier agents are built from. */
const sourceText = (...path: Array<string>) => readFamily(CLAUDE_FAMILY, path.join("/"))
/** Every requirements file of the instruction sources, joined: the requirements as one text. */
const REQUIREMENTS = readdirSync(join(ROOT, "packages/runtime/src/instructions/requirements"), {
  recursive: true,
  encoding: "utf8",
})
  .map((path) => toPosix(path))
  .filter((path) => path.endsWith(".md"))
  .toSorted()
  .map((path) => read("packages/runtime/src/instructions/requirements", path))
  .join("\n")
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
/** A file of `specialist/` as the family of an agent's model gives it. */
const conduct = (name: string, file: string) =>
  readFamily(familyOfAgent(name), `specialist/${file}`)
/** The kind of a specialist file. */
const kindOfAgent = (name: string): AgentKind => baseAgentNamed(name)?.kind ?? "reader"
/**
 * The MCP servers a visual reviewer inspects renders through, as the 0.4.5 `reviewer-visual`
 * allowlist named them: written out here, not read from the source, so a change to the source's
 * list is a change this test sees.
 */
const VISUAL_MCP = [
  "mcp__t3-code__*",
  "mcp__computer-use__*",
  "mcp__claude-in-chrome__*",
  "mcp__Claude_Browser__*",
]
/** The kinds of agent that edit files: the writers and the visual agents. */
const WRITING_KINDS: ReadonlyArray<AgentKind> = ["writer", "visual"]
/** The kinds of agent that drive a browser or the screen: the visual agents and the inspectors. */
const INSPECTING_KINDS: ReadonlyArray<AgentKind> = ["visual", "inspector"]
/**
 * Whether a specialist file writes or reviews code, so its prompt carries the mergeability bar and
 * the quality rules: every file but the light reader, which explores, looks up and validates, and
 * the inspectors, which judge a render, not code.
 */
const judgesCode = (name: string): boolean =>
  name !== "light-reader" && kindOfAgent(name) !== "inspector"
/** What a specialist file can do, which decides the conditional sections of its prompt. */
const shapeOf = (name: string) => ({
  writes: WRITING_KINDS.includes(kindOfAgent(name)),
  judges: judgesCode(name),
  inspects: INSPECTING_KINDS.includes(kindOfAgent(name)),
})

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
  test("the agent CLI keeps the Codex cloud setup out of its start and loads it from its chunks when a mode needs it", async () => {
    const scripts = join(await freshPlugin(), "scripts")
    const entry = await Bun.file(join(scripts, "holyagent-cli.js")).text()
    const imports = [...entry.matchAll(/from "\.\/chunks\/([\w-]+\.js)"/g)].map((m) => m[1])
    const lazy = [...entry.matchAll(/import\("\.\/chunks\/([\w-]+\.js)"\)/g)].map((m) => m[1])
    // The modules of the cloud setup are behind dynamic imports, so no start loads them.
    expect(lazy.length).toBeGreaterThan(0)
    for (const chunk of lazy) expect(imports).not.toContain(chunk)
    // The files still work where they were copied to: the chunks are found beside the entry.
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
      const steps = await run("setup", "codex", "cloud")
      expect({
        code: steps.code,
        instructions: steps.stdout.includes("status: instructions"),
      }).toEqual({
        code: 0,
        instructions: true,
      })
      const preview = await run(
        "setup",
        "codex",
        "cloud",
        "--output",
        join(copy, "x.zip"),
        "--dry-run",
      )
      expect({ code: preview.code, stderr: preview.stderr }).toEqual({ code: 0, stderr: "" })
      expect(preview.stdout).toContain("status: preview")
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

  test("the wrapper is the one executable", async () => {
    const wrapper = join(PLUGIN, "scripts", "holyagent")
    expect(await isExecutable(wrapper)).toBe(true)
    expect(generated.filter((file) => file.executable).map((file) => file.path)).toEqual([
      "packages/integrations/claude/dist/holyagent/scripts/holyagent",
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

  test("the commit hook stages exactly the generated paths", () => {
    const step = read("hk.pkl").split('["generated"]')[1]?.split('["versions"]')[0] ?? ""
    const paths = [...step.matchAll(/"((?:\.claude-plugin|packages\/integrations)\/[^"]+)"/g)].map(
      (match) => match[1],
    )
    expect(step).toContain('"git", "add", "-A", "--"')
    expect(paths).toEqual([
      ...GENERATED_PATHS,
      "packages/integrations/codex/dist",
      "packages/integrations/pi/dist",
      "packages/integrations/pi/dist-standalone",
    ])
  })

  test("the commit hook stages the copies of the version and the lockfile that the build rewrites", () => {
    const step = read("hk.pkl").split('["versions"]')[1]?.split('["commit-msg"]')[0] ?? ""
    const paths = [...step.matchAll(/"((?:packages\/[^"]+\/package\.json)|bun\.lock)"/g)].map(
      (match) => match[1],
    )
    expect(step).toContain('any(git.staged_files, {# == "package.json"})')
    expect(paths).toEqual([...VERSION_COPIES, LOCKFILE])
  })
})

describe("manifests", () => {
  const manifest = JSON.parse(
    read("packages/integrations/claude/dist/holyagent/.claude-plugin/plugin.json"),
  ) as Record<string, unknown>
  const marketplace = JSON.parse(read(MARKETPLACE_PATH)) as Record<string, unknown>

  test("the plugin is named, and holds the package's version in a file of its own", () => {
    expect(read(`${ROOT_PLUGIN_DIRECTORY}/${PLUGIN_VERSION_FILE}`)).toBe(`${packageJson.version}\n`)
    expect(manifest).toMatchObject({
      name: "holyagent",
      author: { name: "davidbasilefilho" },
      license: "Apache-2.0",
    })
  })

  test("no manifest or entry names a version, which would hold people on a channel at the copy they have", () => {
    for (const { name } of [{ name: "holyagent" }, ...SKILL_CATEGORIES])
      expect(
        JSON.parse(read(`${pluginDirectory(name)}/.claude-plugin/plugin.json`)),
      ).not.toHaveProperty("version")
    for (const entry of marketplace["plugins"] as ReadonlyArray<object>)
      expect(entry).not.toHaveProperty("version")
  })

  test("the marketplace points at the root plugin and each category plugin, which are sibling folders", () => {
    expect(marketplace).toMatchObject({
      name: "holyagent",
      owner: { name: "davidbasilefilho" },
    })
    const plugins = marketplace["plugins"] as Array<Record<string, unknown>>
    expect(plugins[0]).toEqual({
      name: "holyagent",
      source: "./packages/integrations/claude/dist/holyagent",
      description: manifest.description,
    })
    expect(plugins.slice(1).map((plugin) => plugin["name"])).toEqual(
      SKILL_CATEGORIES.map(({ name }) => name),
    )
    for (const plugin of plugins.slice(1))
      expect(plugin).toMatchObject({
        source: `./packages/integrations/claude/dist/${String(plugin["name"])}`,
      })
  })
})

describe("hooks", () => {
  const { hooks } = JSON.parse(
    read("packages/integrations/claude/dist/holyagent/hooks/hooks.json"),
  ) as {
    hooks: Record<string, Array<{ matcher?: string; hooks: Array<Record<string, unknown>> }>>
  }
  const command = (name: string, extra: Record<string, unknown> = {}, script = "hook.js") => ({
    type: "command",
    command: "bun",
    args: [
      "--no-env-file",
      "--config=${CLAUDE_PLUGIN_ROOT}/scripts/empty-bunfig.toml",
      `\${CLAUDE_PLUGIN_ROOT}/scripts/${script}`,
      "hook",
      name,
    ],
    timeout: 10,
    ...extra,
  })

  test("are exactly the session, rules, workflow, destructive-git, launch, cloud-child and stop-reminder hooks, in exec form that runs bun on the bundle, with no shell", () => {
    expect(hooks).toEqual({
      SessionStart: [
        { matcher: "startup|resume|clear|compact", hooks: [command("session-start")] },
      ],
      UserPromptSubmit: [{ hooks: [command("root-rules", {}, "root-rules.js")] }],
      PreToolUse: [
        {
          matcher: "Workflow",
          hooks: [command("workflow", { onFailure: "block" }, "workflow-hook.js")],
        },
        {
          matcher:
            "^(?!(?:Read|Grep|Glob|LSP|ToolSearch|WebFetch|WebSearch|TodoWrite|TaskCreate|TaskGet|TaskList|TaskUpdate)$)",
          hooks: [command("root-rules", {}, "cloud-gate.js")],
        },
        {
          matcher: "Bash",
          hooks: [
            command("destructive-git", { if: "Bash(*git*)" }, "destructive-git-hook.js"),
            command("destructive-git", { if: "Bash(*gh*merge*)" }, "destructive-git-hook.js"),
          ],
        },
        {
          matcher: "PowerShell",
          hooks: [
            command("destructive-git", { if: "PowerShell(*git*)" }, "destructive-git-hook.js"),
            command("destructive-git", { if: "PowerShell(*gh*merge*)" }, "destructive-git-hook.js"),
          ],
        },
      ],
      PostToolUse: [
        { matcher: "Agent", hooks: [command("agent-launch")] },
        { matcher: CHILD_TOOL_MATCHER, hooks: [command("cloud-child")] },
      ],
      Stop: [{ hooks: [command("stop-reminder")] }],
    })
  })

  test("the cloud-child hook runs only for the session tools of the cloud server", () => {
    const matcher = new RegExp(CHILD_TOOL_MATCHER)
    for (const tool of ["create_session", "archive_session", "get_session", "list_sessions"])
      expect(matcher.test(`mcp__claude-code-remote__${tool}`)).toBe(true)
    for (const tool of ["send_message", "mcp__other__create_session", "create_session"])
      expect(matcher.test(tool)).toBe(false)
  })

  describe("the PreToolUse rules matcher, as the host evaluates it", () => {
    const gate = (hooks.PreToolUse ?? []).find((group) =>
      group.hooks.some((hook) =>
        (hook.args as Array<string>).some((arg) => arg.endsWith("/cloud-gate.js")),
      ),
    )
    if (gate === undefined) throw new Error("no PreToolUse group runs the cloud gate")
    const starts = (tool: string) => hostMatches(gate.matcher, tool)

    test("still starts the hook for every tool that acts or dispatches, MCP and unknown tools included", () => {
      const acting = [
        "Bash",
        "PowerShell",
        "Monitor",
        "Edit",
        "Write",
        "NotebookEdit",
        "Agent",
        "Workflow",
        "Skill",
        "TaskStop",
        "SendMessage",
        "EnterWorktree",
        "ExitPlanMode",
        "AskUserQuestion",
        "mcp__github__create_pull_request",
        "mcp__plugin_holyagent_state__read",
        "mcp__read__Read",
        // A name that merely starts with a skipped one is another tool.
        "ReadMcpResourceTool",
        "GrepAll",
        "Reader",
        // A tool the host adds later is not skipped until this list names it.
        "SomeFutureTool",
      ]
      expect(acting.filter((tool) => !starts(tool))).toEqual([])
    })
  })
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

  test("the cloud route names the latest line, with no placeholder, and no version a release could outdate", () => {
    expect(text).toContain(`\`${CLOUD_SETUP_COMMAND}\``)
    expect(text).not.toContain("{{")
    expect(CLOUD_SETUP_COMMAND).toContain("holyagent@latest")
    expect(CLOUD_SETUP_COMMAND).not.toContain(`holyagent@${packageJson.version}`)
  })
})

describe("agents", () => {
  test("have the root and the ten base agents, and none under an old role name", () => {
    const names = generated
      .filter((file) => file.path.includes("/agents/"))
      .map((file) => file.path.split("/").at(-1)?.replace(/\.md$/, "") ?? "")
      .toSorted()
    expect(SPECIALISTS.toSorted()).toEqual([
      "default-inspector",
      "default-reader",
      "default-visual",
      "default-writer",
      "heavy-inspector",
      "heavy-reader",
      "heavy-visual",
      "heavy-writer",
      "light-reader",
      "light-writer",
    ])
    expect(names).toEqual(["holyagent", ...SPECIALISTS].toSorted())
    for (const name of ["holyagent", ...SPECIALISTS])
      expect(field(agent(name)?.content ?? "", "name")).toBe(name)
  })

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
    for (const file of generated.filter((f) => f.path.includes("/agents/")))
      expect(frontmatter(file.content)).not.toMatch(/Worker\.|Reviewer\.|Explorer\.|Librarian\./)
  })

  test("each old role name still resolves to a shipped base agent of its kind and tier, for the records that hold one", () => {
    const expected: Record<string, string> = {
      "explorer-map": "light-reader",
      "explorer-lookup": "light-reader",
      "explorer-trace": "default-reader",
      "librarian-lookup": "light-reader",
      "librarian-research": "default-reader",
      "worker-operations": "light-writer",
      "worker-validation": "light-reader",
      "worker-mechanical": "light-writer",
      "worker-implementation": "default-writer",
      "worker-integration": "default-writer",
      "worker-debugging": "default-writer",
      "worker-visual": "default-visual",
      "reviewer-code": "default-reader",
      "reviewer-testing": "default-reader",
      "reviewer-security": "heavy-reader",
      "reviewer-artifact": "default-reader",
      "reviewer-audit": "light-reader",
      "reviewer-visual": "default-inspector",
    }
    expect(BASE_AGENT_ALIASES).toEqual(expected)
    for (const [old, base] of Object.entries(expected)) {
      expect({ old, shipped: agent(old) !== undefined }).toEqual({ old, shipped: false })
      expect({ base, shipped: agent(base) !== undefined }).toEqual({ base, shipped: true })
    }
  })

  test("the root's body is the files of root/ in the fixed order", () => {
    // The history rules continue the bullet list before them; every other section is a paragraph.
    const body = ROOT_SECTIONS.map(
      (name, at) =>
        `${at === 0 ? "" : name === HISTORY_RULES_FILE ? "\n" : "\n\n"}${sourceText(
          "root",
          name,
        ).trim()}`,
    ).join("")
    expect(agent("holyagent")?.content.endsWith(`\n---\n\n${body}\n`)).toBe(true)
    expect(ROOT_SECTIONS.slice(0, ROOT_CORE_FILES.length)).toEqual([...ROOT_CORE_FILES])
  })

  test("the root prompt opens with the exact core the session-start hook injects", () => {
    const content = agent("holyagent")?.content ?? ""
    const body = content.slice(content.indexOf("\n---\n\n") + "\n---\n\n".length)
    expect(body.startsWith(`${ROOT_CORE}\n\n`)).toBe(true)
  })

  test("every requirement of requirements/ is implemented by a section that reaches its agents", () => {
    const { ids } = parseRequirements(REQUIREMENTS)
    expect(new Set(ids).size).toBe(ids.length)
    const coverage = REQUIREMENT_COVERAGE[CLAUDE_FAMILY]
    expect(ids.toSorted()).toEqual(Object.keys(coverage).toSorted())

    const assembled = [
      ...SKILLS.map((name) => `skills/${name}/SKILL.md`),
      ...HILLCLIMB_REFERENCES.map((reference) => `skills/hillclimb/references/${reference}.md`),
      ...METHODS_REFERENCES.map((reference) => `skills/methods/references/${reference}.md`),
      ...ORCHESTRATION_REFERENCES.map(
        (reference) => `skills/orchestration/references/${reference}.md`,
      ),
      ...ROOT_SECTIONS.map((name) => toPosix(normalize(`root/${name}`))),
      ...SPECIALIST_SECTIONS.map((name) => toPosix(normalize(`specialist/${name}`))),
      ...CONDITIONAL_SECTIONS.map(({ file }) => `specialist/${file}`),
      "shared/materiality.md",
      "design-core/core.md",
    ]
    for (const [id, entry] of Object.entries(coverage)) {
      // A requirement that code or documentation carries has no section to reach agents; the
      // runtime tests check that file.
      if ("carriedBy" in entry) continue
      const { section, phrase } = entry
      expect({ id, assembled: assembled.includes(section) }).toEqual({ id, assembled: true })
      expect({ id, holds: sourceText(section).includes(phrase) }).toEqual({ id, holds: true })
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

  test("every file of root/ and specialist/ is assembled, every assembled file exists, and no role folder is left", () => {
    const assembled = (folder: string, names: ReadonlyArray<string>) => {
      expect({ folder, files: familyPaths(CLAUDE_FAMILY, folder) }).toEqual({
        folder,
        files: [...names].toSorted(),
      })
      expect(new Set(names).size).toBe(names.length)
    }
    // The shared files sit in a folder of their own and are listed by their path from the folder.
    const own = (name: string) => !name.startsWith("../")
    assembled("root", ROOT_SECTIONS.filter(own))
    assembled("specialist", [
      ...SPECIALIST_SECTIONS.filter(own),
      ...CONDITIONAL_SECTIONS.map(({ file }) => file),
    ])
    for (const name of [...ROOT_SECTIONS, ...SPECIALIST_SECTIONS].filter((entry) => !own(entry)))
      expect({
        name,
        listed: familyPaths(CLAUDE_FAMILY, "shared").includes(name.replace("../shared/", "")),
      }).toEqual({ name, listed: true })
    // The method of each kind of work is a reference of the `methods` skill, not a folder of roles.
    expect(familyPaths(CLAUDE_FAMILY, "roles")).toEqual([])
    expect(familyPaths(CLAUDE_FAMILY, "skills/methods/references")).toEqual(
      METHODS_REFERENCES.map((name) => `${name}.md`).toSorted(),
    )
  })

  test("a specialist is its conduct sections, then the sections its kind needs, in the fixed order", () => {
    for (const name of SPECIALISTS) {
      const text = agent(name)?.content ?? ""
      const parts = [
        ...SPECIALIST_SECTIONS.map((section) => conduct(name, section).trim()),
        ...CONDITIONAL_SECTIONS.filter(({ applies }) => applies(shapeOf(name))).map(({ file }) =>
          Effect.runSync(
            embedMateriality(conduct(name, file), read(MATERIALITY_FILE), file),
          ).trim(),
        ),
      ]
      const at = parts.map((part) => text.indexOf(part))
      expect({ name, found: at.every((position) => position >= 0) }).toEqual({ name, found: true })
      expect(at).toEqual(at.toSorted((a, b) => a - b))
    }
  })

  test("the base agents run in the background with a warm cache, each on its tier's model and effort, with the conduct and the sections of its kind", () => {
    const launches: Record<string, string> = {
      "light-reader": "sonnet low",
      "default-reader": "opus low",
      "heavy-reader": "opus high",
      "light-writer": "sonnet low",
      "default-writer": "opus low",
      "heavy-writer": "opus high",
      "default-visual": "opus low",
      "heavy-visual": "opus high",
      "default-inspector": "opus low",
      "heavy-inspector": "opus high",
    }
    expect(Object.keys(launches).toSorted()).toEqual(SPECIALISTS.toSorted())
    for (const entry of BASE_AGENTS) expect(entry.model).toBe(TIER_MODELS[entry.tier])
    for (const [name, launch] of Object.entries(launches)) {
      const text = agent(name)?.content ?? ""
      // The effort a launch passes wins; the file's own applies when it passes none.
      expect({ name, launch: `${field(text, "model")} ${field(text, "effort")}` }).toEqual({
        name,
        launch,
      })
      expect(field(text, "background")).toBe("true")
      // The cache lifetime is the user's `subagentPromptCacheTtl`, which setup defaults to 5 minutes.
      expect(frontmatter(text)).not.toContain("cacheTtl")
      expect(text).toContain(`You are the holyagent ${name} specialist.`)
      for (const section of SPECIALIST_SECTIONS)
        expect(text).toContain(conduct(name, section).trim())
    }
  })

  test("each capability has exactly its tools: a reader cannot edit, an inspector can neither edit nor run commands, a writer and a visual agent edit and run commands, a visual agent also inspects through the visual MCP servers, and none can spawn agents, run workflows or message", () => {
    const reading = ["Read", "Bash", "WebSearch", "WebFetch", "Skill", "Monitor", "Grep", "Glob"]
    const writing = ["Read", "Write", "Edit", "Bash", "Skill", "Monitor", "Grep", "Glob"]
    // An inspector reads and searches, loads skills and the deferred MCP tools, and names the MCP
    // servers it inspects renders through, and nothing else.
    const inspecting = ["Read", "Skill", "Grep", "Glob", "ToolSearch", ...VISUAL_MCP]
    for (const name of ["default-inspector", "heavy-inspector"]) {
      const path = `agents/${name}.md`
      expect({ name, tools: allowedTools(path).toSorted() }).toEqual({
        name,
        tools: inspecting.toSorted(),
      })
      for (const tool of BUILTIN_TOOLS.filter((built) => !inspecting.includes(built)))
        expect({ name, tool, withheld: withholds(path, tool) }).toEqual({
          name,
          tool,
          withheld: true,
        })
    }
    for (const name of ["light-reader", "default-reader", "heavy-reader"]) {
      const path = `agents/${name}.md`
      expect({ name, tools: allowedTools(path).toSorted() }).toEqual({
        name,
        tools: reading.toSorted(),
      })
      for (const tool of ["Write", "Edit", "NotebookEdit"])
        expect({ name, tool, withheld: withholds(path, tool) }).toEqual({
          name,
          tool,
          withheld: true,
        })
    }
    for (const name of ["light-writer", "default-writer", "heavy-writer"])
      expect({ name, tools: allowedTools(`agents/${name}.md`).toSorted() }).toEqual({
        name,
        tools: writing.toSorted(),
      })
    // A visual agent writes like a writer and inspects renders like an inspector: ToolSearch loads
    // the deferred visual MCP tools it names.
    for (const name of ["default-visual", "heavy-visual"])
      expect({ name, tools: allowedTools(`agents/${name}.md`).toSorted() }).toEqual({
        name,
        tools: [...writing, "ToolSearch", ...VISUAL_MCP].toSorted(),
      })
    for (const name of [
      "light-writer",
      "default-writer",
      "heavy-writer",
      "default-visual",
      "heavy-visual",
    ])
      for (const tool of ["Agent", "Workflow", "SendMessage"])
        expect({ name, tool, withheld: withholds(`agents/${name}.md`, tool) }).toEqual({
          name,
          tool,
          withheld: true,
        })
  })

  test("the root keeps exactly its built-in tools, Grep and Glob included", () => {
    const root = [
      "Agent",
      "SendMessage",
      "AskUserQuestion",
      "Skill",
      "Monitor",
      "Workflow",
      "TaskCreate",
      "TaskUpdate",
      "TaskList",
      "TaskGet",
      "TaskStop",
      "Read",
      "Write",
      "Edit",
      "Bash",
      "Grep",
      "Glob",
    ]
    const effective = BUILTIN_TOOLS.filter(
      (tool) => !deniedTools("agents/holyagent.md").includes(tool),
    )
    // ToolSearch loads deferred MCP tools, so the root keeps it besides its built-ins.
    expect(effective.toSorted()).toEqual([...root, "ToolSearch"].toSorted())
    // The documented built-ins a background subagent keeps, and the root's extras, are all covered.
    for (const tool of ["Write", "Edit", "NotebookEdit", "Bash", "WebSearch", "WebFetch", "Agent"])
      expect(BUILTIN_TOOLS).toContain(tool)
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

  test("a skill without the audit section fails the build instead of shipping unchanged", () => {
    expect(() =>
      withHostAudit([{ path: "instruction-writing/SKILL.md", content: "# Writing\n" }]),
    ).toThrow('no "Auditing instructions" section')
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

test("Claude agents name owned skills for the Skill tool and the host lists them natively", () => {
  for (const name of SPECIALISTS) {
    const prompt = agent(name)?.content ?? ""
    // The design skills share one line, for the agents whose work may render. The light writer does
    // specified mechanical work and a reader judges no render, so neither is sent to one.
    const designs = kindOfAgent(name) !== "reader" && name !== "light-writer"
    for (const entry of OWNED_SKILLS)
      expect({
        name,
        skill: entry.name,
        routed: prompt.includes(CLAUDE_SKILLS.reference(entry.name)),
      }).toEqual({
        name,
        skill: entry.name,
        routed:
          entry.roles.includes(kindOfAgent(name)) ||
          (designs && DESIGN_SKILLS.includes(entry.name)),
      })
    expect(withholds(`agents/${name}.md`, "Skill")).toBe(false)
  }
  // The host lists every skill of the plugin's `skills/` folder, setup included; the model can load
  // each of them.
  expect(
    generated
      .filter((file) => file.path.startsWith(`${ROOT_PLUGIN_DIRECTORY}/skills/`))
      .map((f) => f.path),
  ).toEqual(
    [
      ...[...SKILLS, "setup"].map((name) => `skills/${name}/SKILL.md`),
      ...HILLCLIMB_REFERENCES.map((reference) => `skills/hillclimb/references/${reference}.md`),
      ...METHODS_REFERENCES.map((reference) => `skills/methods/references/${reference}.md`),
      ...ORCHESTRATION_REFERENCES.map(
        (reference) => `skills/orchestration/references/${reference}.md`,
      ),
      "skills/web-design/scripts/capture.mjs",
    ]
      .toSorted()
      .map((path) => `${ROOT_PLUGIN_DIRECTORY}/${path}`),
  )
  for (const name of [...SKILLS, "setup"])
    expect({
      name,
      invocationOff: field(
        generated.find((file) => file.path === `${ROOT_PLUGIN_DIRECTORY}/skills/${name}/SKILL.md`)
          ?.content ?? "",
        "disable-model-invocation",
      ),
    }).toEqual({ name, invocationOff: undefined })
  const plugin =
    generated.find((file) => file.path.endsWith(".claude-plugin/plugin.json"))?.content ?? "{}"
  expect(JSON.parse(plugin)).not.toHaveProperty("skills")
})
