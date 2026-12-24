import { describe, expect, test } from "bun:test"
import { existsSync, readdirSync, readFileSync } from "node:fs"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, normalize, win32 } from "node:path"

import { $ } from "bun"
import { Effect } from "effect"

import { LOCKFILE, VERSION_COPIES } from "../../../../scripts/bump-version.ts"
import { Dimension } from "../../../core/src/domain/assignment.ts"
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
  TIER_EFFORTS,
  TIER_MODELS,
} from "../../../core/src/domain/route.ts"
import { PLUGIN_VERSION_FILE } from "../../../core/src/setup/plugin-copy.ts"
import { CLOUD_SETUP_COMMAND, ROOT_EFFORTS } from "../../../core/src/setup/settings.ts"
import { CHILD_TOOL_MATCHER } from "../../../runtime/src/cli/cloud-children.ts"
import {
  PRECEDENCE_FILE,
  RECORDS_FILE,
  ROOT_CORE_FILES,
  WRITING_FILE,
} from "../../../runtime/src/instructions/claude-5.5/root-core.ts"
import { ROOT_CORE } from "../../../runtime/src/instructions/claude-5.6/root-core.ts"
import { REQUIREMENT_COVERAGE } from "../../../runtime/src/instructions/coverage.ts"
import type { Family } from "../../../runtime/src/instructions/families.ts"
import { parseRequirements } from "../../../runtime/src/instructions/requirements.ts"
import {
  DESIGN_SKILLS,
  embedMateriality,
  OWNED_SKILLS,
  SKILL_CATEGORIES,
  skillFiles,
} from "../../../runtime/src/instructions/skills.ts"
import { codexMarketplaceFiles } from "../../../runtime/src/setup/codex/assets.ts"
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
  CODE_QUALITY_SECTION,
  CONDITIONAL_SECTIONS,
  HISTORY_RULES_FILE,
  INSPECTION_SECTION,
  MATERIALITY_FILE,
  MERGE_READY_SECTION,
  NATIVE_WEB_TOOLS,
  ROOT_SECTIONS,
  SEARCH_FILE,
  SPECIALIST_SECTIONS,
  WRITER_SECTION,
} from "../src/agents.ts"
import {
  CLAUDE_FAMILY,
  DIST_DIRECTORY,
  familyOfModel,
  generatedNote,
  ROOT_PLUGIN_DIRECTORY,
} from "../src/files.ts"
import {
  DESCRIPTION,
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
const AGENTS = join("packages", "integrations", "claude", "dist", "holyagent", "agents")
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

/** The paths of every file below a path of the repository, relative to the repository. */
const filesBelow = async (path: string): Promise<ReadonlyArray<string>> => {
  const absolute = join(ROOT, path)
  if (await Bun.file(absolute).exists()) return [path]
  return (await Array.fromAsync(new Bun.Glob("**/*").scan({ cwd: absolute, dot: true })))
    .map((file) => toPosix(join(path, file)))
    .toSorted()
}

const generated = await generate()
const agent = (name: string) => generated.find((file) => file.path.endsWith(`agents/${name}.md`))
/** An owned skill as the plugin ships it: a native skill below the plugin's `skills/` folder. */
const ownedSkill = (name: string) =>
  generated.find((file) => file.path === `${ROOT_PLUGIN_DIRECTORY}/skills/${name}/SKILL.md`)
/**
 * The root-internal skills the root loads on demand. The orchestration, version-control and asking
 * detail moved out of the root text into them, so a root rule that moved is read here.
 */
const ROOT_INTERNAL_SKILLS = ["asking-questions", "orchestration", "version-control"] as const
/** The root agent's text followed by the root-internal skills, as the plugin ships them. */
const rootWithSkills = (): string =>
  [
    agent("holyagent")?.content ?? "",
    ...ROOT_INTERNAL_SKILLS.map((name) => ownedSkill(name)?.content ?? ""),
    // The workflow script rules are the orchestration skill's reference, read with a workflow tool.
    generated.find(
      (file) =>
        file.path ===
        `${ROOT_PLUGIN_DIRECTORY}/skills/orchestration/references/workflow-scripts.md`,
    )?.content ?? "",
  ].join("\n")
const frontmatter = (text: string) => text.split("\n---\n")[0] ?? ""
/** A reference file of the `methods` skill as the plugin ships it. */
const reference = (name: string): string =>
  generated.find(
    (file) => file.path === `${ROOT_PLUGIN_DIRECTORY}/skills/methods/references/${name}.md`,
  )?.content ?? ""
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

  test("the plugin ships no prebuilt workflow: the root writes each script on the spot", () => {
    expect(generated.filter((file) => file.path.includes("/workflows/"))).toEqual([])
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

  test("generated files carry the note where their format allows one", () => {
    for (const file of generated) {
      const noted = !file.path.endsWith(".json") && !file.path.endsWith(PLUGIN_VERSION_FILE)
      expect({
        path: file.path,
        noted: file.content.includes("Generated by packages/integrations/claude/build.ts"),
      }).toEqual({
        path: file.path,
        noted,
      })
    }
  })

  test("no frontend-design file, skill, license or mention is generated or built, and its vendor folder is gone", async () => {
    const mentions = /frontend.design/i
    expect(generated.filter((file) => mentions.test(file.path))).toEqual([])
    expect(
      generated.filter((file) => mentions.test(file.content)).map((file) => file.path),
    ).toEqual([])
    expect((await filesBelow(DIST_DIRECTORY)).filter((path) => mentions.test(path))).toEqual([])
    expect(readdirSync(join(ROOT, "packages/integrations/claude"))).not.toContain("vendor")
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

  test("nothing depends on another plugin, and no generated file names Exa or Billion Context", () => {
    expect(manifest).not.toHaveProperty("dependencies")
    expect(marketplace).not.toHaveProperty("allowCrossMarketplaceDependenciesOn")
    // The bundled scripts carry the runtime, whose Pi code keeps both; the instructions must not.
    for (const file of generated.filter((entry) => !entry.path.endsWith(".js")))
      expect(file.content).not.toMatch(/\bexa\b|(?:web_search|web_fetch)_exa|billion[- ]context/i)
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

  test("no plugin sets the session's agent, which Claude Code is retiring: setup writes it for the user", () => {
    expect(
      generated.map(({ path }) => path).filter((path) => path.endsWith("settings.json")),
    ).toEqual([])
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

  test("no hook guards the model of a launch: a base agent pins its tier's model, and nothing runs before the Agent tool or after a model switch", () => {
    expect(Object.keys(hooks)).not.toContain("PostModelSwitch")
    const before = (hooks.PreToolUse ?? []).map((group) => group.matcher)
    expect(before).not.toContain("Agent")
    const names = Object.values(hooks).flatMap((groups) =>
      groups.flatMap((group) => group.hooks.map((hook) => (hook.args as Array<string>).at(-1))),
    )
    expect(names).not.toContain("model-guard")
    // The session hook starts alone: nothing records the session's model any more.
    const starting = (hooks.SessionStart ?? []).flatMap((group) => group.hooks)
    expect(starting.map((hook) => (hook.args as Array<string>).at(-1))).toEqual(["session-start"])
  })

  test("the launch hooks run only for the Agent tool and the cloud-session tools, and never block", () => {
    const launch = hooks.PostToolUse ?? []
    expect(launch.map((group) => group.matcher)).toEqual(["Agent", CHILD_TOOL_MATCHER])
    const matcher = new RegExp(CHILD_TOOL_MATCHER)
    for (const tool of ["create_session", "archive_session", "get_session", "list_sessions"])
      expect(matcher.test(`mcp__claude-code-remote__${tool}`)).toBe(true)
    for (const tool of ["send_message", "mcp__other__create_session", "create_session"])
      expect(matcher.test(tool)).toBe(false)
    for (const hook of launch.flatMap((group) => group.hooks))
      expect(hook).not.toHaveProperty("onFailure")
  })

  test("the rules hook runs for every prompt and, through the cloud gate, every tool that can act, and never blocks", () => {
    const rules = [...(hooks.UserPromptSubmit ?? []), ...(hooks.PreToolUse ?? [])].filter((group) =>
      group.hooks.some((hook) => (hook.args as Array<string>).at(-1) === "root-rules"),
    )
    expect(rules.map((group) => [group.matcher === undefined, group.hooks.length])).toEqual([
      [true, 1],
      [false, 1],
    ])
    for (const hook of rules.flatMap((group) => group.hooks))
      expect(hook).not.toHaveProperty("onFailure")
  })

  describe("the PreToolUse rules matcher, as the host evaluates it", () => {
    const gate = (hooks.PreToolUse ?? []).find((group) =>
      group.hooks.some((hook) =>
        (hook.args as Array<string>).some((arg) => arg.endsWith("/cloud-gate.js")),
      ),
    )
    if (gate === undefined) throw new Error("no PreToolUse group runs the cloud gate")
    const starts = (tool: string) => hostMatches(gate.matcher, tool)

    test("skips exactly the tools that only observe, look up or keep a task list", () => {
      const skipped = [
        "Read",
        "Grep",
        "Glob",
        "LSP",
        "ToolSearch",
        "WebFetch",
        "WebSearch",
        "TodoWrite",
        "TaskCreate",
        "TaskGet",
        "TaskList",
        "TaskUpdate",
      ]
      expect(skipped.filter(starts)).toEqual([])
    })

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

    test("is read by the host as a regular expression, not as a list of names", () => {
      expect(/^[A-Za-z0-9_ ,|-]+$/.test(gate.matcher ?? "")).toBe(false)
      expect(hostMatches("Edit|Write", "Write")).toBe(true)
      expect(hostMatches("Read", "ReadMcpResourceTool")).toBe(false)
      expect(hostMatches("^Notebook", "NotebookEdit")).toBe(true)
      expect(hostMatches(undefined, "Anything")).toBe(true)
    })
  })

  test("the one hook on shell calls asks about destructive Git and nothing else: the other rules are instruction text", () => {
    expect(JSON.stringify(hooks)).not.toContain("redirect")
    expect(JSON.stringify(hooks)).not.toContain("vcs-reminder")
    const shell = (hooks.PreToolUse ?? []).filter(
      (group) => group.matcher === "Bash" || group.matcher === "PowerShell",
    )
    expect(shell.map((group) => group.matcher)).toEqual(["Bash", "PowerShell"])
    for (const group of shell) {
      expect(group.hooks.map((hook) => (hook.args as Array<string>).at(-1))).toEqual([
        "destructive-git",
        "destructive-git",
      ])
      // The host starts it only for a call whose command mentions git or merges with gh, and a
      // failure in it lets the call go on to the normal permission flow.
      expect(group.hooks.map((hook) => hook["if"])).toEqual([
        `${group.matcher}(*git*)`,
        `${group.matcher}(*gh*merge*)`,
      ])
      for (const hook of group.hooks) expect(hook).not.toHaveProperty("onFailure")
    }
    // No other hook names the shell, in a matcher or an `if` rule.
    const others = Object.values(hooks)
      .flat()
      .filter((group) => !shell.includes(group))
    expect(JSON.stringify(others)).not.toMatch(/Bash|PowerShell/)
    // Only the workflow hook can block.
    const blocking = Object.values(hooks)
      .flat()
      .flatMap((group) => group.hooks)
      .filter((hook) => "onFailure" in hook)
    expect(blocking.map((hook) => (hook.args as Array<string>).at(-1))).toEqual(["workflow"])
  })

  test("does not resend a specialist's state rules at SubagentStart", () => {
    expect(hooks.SubagentStart).toBeUndefined()
  })
})

describe("the setup skill", () => {
  const command = generated.find(
    (file) => file.path === `${ROOT_PLUGIN_DIRECTORY}/skills/setup/SKILL.md`,
  )
  const text = command?.content ?? ""

  test("the generator emits /holyagent:setup as a skill, with the generated note in its frontmatter", () => {
    expect(command).toBeDefined()
    expect(frontmatter(text)).toContain("# Generated by")
    expect(field(text, "name")).toBe("setup")
    expect(field(text, "description")).toBeTruthy()
  })

  test("the plugin ships no legacy commands/ entry", async () => {
    expect(
      generated.filter((file) => file.path.startsWith(`${ROOT_PLUGIN_DIRECTORY}/commands/`)),
    ).toEqual([])
    expect(
      (await filesBelow(DIST_DIRECTORY)).filter((path) => path.includes("/commands/")),
    ).toEqual([])
  })

  test("the model can load it, with a short description limited to an incomplete-setup, open-question, failed cloud run or review, undo or turn-off request", () => {
    expect(field(text, "disable-model-invocation")).toBeUndefined()
    const description = field(text, "description") ?? ""
    // The description joins every session's context, so it stays one short sentence.
    expect(description.length).toBeLessThanOrEqual(160)
    expect(description).toContain("SessionStart reports HolyAgent setup incomplete")
    expect(description).toContain("open setup questions")
    expect(description).toContain("failed cloud run")
    expect(description).toMatch(/review, undo or turn off/)
  })

  test("it asks only what `setup status` lists, through the question tool, and applies the answers as flags in one run", () => {
    expect(text).toContain("with `status` in place of `$ARGUMENTS`")
    expect(text).toContain("It is read-only")
    expect(text).toContain("ask through the question tool")
    expect(text).toContain("Ask only what `status` lists")
    expect(text).toContain("one confirmation, not three questions")
    expect(text).toContain(
      "run step 1's command once with `--keep-effort` and every answer as a flag",
    )
    // The question texts live in `setup status`, not here.
    expect(text).not.toContain("Record how HolyAgent's own commands")
    expect(text).not.toContain("`Yes, record it (recommended)`")
    expect(text).toContain("Run `--telemetry-remote create` once")
  })

  test("in a cloud session the answers are saved on the environment's script line, with a repository's URL and never create", () => {
    // The line carries the flags, so the next container writes the choice and nothing asks again.
    expect(text).toContain("put the flags inside the parentheses, before the closing one")
    expect(text).toContain("`--telemetry-remote <url>`")
    expect(text).toContain("never `create`")
    // The host's environment tool shows the person a card; without it the line is given to paste.
    expect(text).toContain("`update_environment`")
    expect(text).toContain("the person approves the change on a card")
    expect(text).toContain("give the exact line to paste")
    expect(text).toContain("needs git push access to that repository from the container")
  })

  test("the release channel is a cloud session's question only, and the line is built from the answer", () => {
    expect(text).toContain("The release channel is a question only in a cloud session")
    expect(text).toContain("a local session is never asked")
    expect(text).toContain("it is `holyagent@<channel>` and carries `--channel <channel>`")
    // The failed or missing run is reported next session, because the line ends in `|| true`.
    expect(text).toContain("Its `|| true` keeps a failed run from stopping the session")
    expect(text).toContain("A failed cloud setup run")
    expect(field(text, "argument-hint")).toContain("[--channel latest|dev|<version>]")
    // The wording of each channel lives in `setup status`.
    expect(text).not.toContain("the newest stable release")
  })

  test("it names the switch that turns the Claude integration off and what it takes back", () => {
    expect(text).toContain("`holyagent settings set claude.enable false`")
    expect(text).toContain("the current project's local scope")
  })

  test("it repairs an incomplete setup without a dry run or confirmation, never asks about the git instructions, reports briefly and returns to the task", () => {
    expect(text).toContain("no `--dry-run`, preview or confirmation")
    expect(text).toContain("Do not ask about Claude Code's built-in git instructions")
    expect(text).not.toContain("Drop Claude Code's built-in git instructions?")
    expect(text).not.toContain("`Apply (recommended)` first")
    expect(text).toContain("--git-instructions apply")
    expect(text).toContain("say in one or two lines what changed")
    expect(text).toContain("go back to the user's task")
  })

  test("its argument hint still accepts the git answer and none of the removed opt-in flags", () => {
    const hint = field(text, "argument-hint") ?? ""
    expect(hint).toContain("--git-instructions apply|keep")
    for (const removed of ["--deny-native-web", "--omit-git-instructions", "--opus-high-effort"])
      expect(text).not.toContain(removed)
  })

  test("it pre-authorizes only the setup and doctor invocations of the plugin's own CLI, and runs nothing outside it", () => {
    const allowed = (field(text, "allowed-tools") ?? "").split(", ")
    expect(allowed).toHaveLength(2)
    expect(allowed[0]).toMatch(/^Bash\(bun [^)]*holyagent\.js\*? setup\*\)$/)
    expect(allowed[1]).toMatch(/^Bash\(bun [^)]*holyagent\.js\*? doctor\*\)$/)
    // The skill also asks for doctor and settings, so it may not say to run setup alone.
    expect(text).toContain("Run only this CLI's `setup`, `doctor` and `settings` commands")
    expect(text).not.toContain("Run nothing else")
  })

  test("the cloud route names the latest line, with no placeholder, and no version a release could outdate", () => {
    expect(text).toContain(`\`${CLOUD_SETUP_COMMAND}\``)
    expect(text).not.toContain("{{")
    expect(CLOUD_SETUP_COMMAND).toContain("holyagent@latest")
    expect(CLOUD_SETUP_COMMAND).not.toContain(`holyagent@${packageJson.version}`)
  })

  test("the setup command separates its scoped writes from local and cloud startup", () => {
    expect(text).toContain('"${CLAUDE_PLUGIN_ROOT}/scripts/holyagent.js" setup $ARGUMENTS')
    expect(text).toContain('--config="${CLAUDE_PLUGIN_ROOT}/scripts/empty-bunfig.toml"')
    expect(text).toContain("show the report exactly as printed")
    expect(text).toContain("restart local Claude Code")
    expect(text).toContain("open a new Claude Code cloud session")
    expect(text).toContain("Do not claim activation from the settings report")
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

  test("an agent's text comes from the family of the model it runs: 5.6 for sonnet and opus, 5.5 for haiku", async () => {
    expect(familyOfModel("haiku")).toBe("claude-5.5")

    const files = ["working.md", RECORDS_FILE]
    for (const name of SPECIALISTS) {
      const text = agent(name)?.content ?? ""
      expect(["sonnet", "opus"]).toContain(field(text, "model") ?? "")
      for (const file of files)
        for (const family of ["claude-5.5", "claude-5.6"] as const)
          expect({
            name,
            file,
            family,
            holds: text.includes(readFamily(family, `specialist/${file}`).trim()),
          }).toEqual({ name, file, family, holds: family === "claude-5.6" })
    }
    const root = agent("holyagent")?.content ?? ""
    expect(root).toContain(readFamily("claude-5.6", "root/task-list.md").trim())
    expect(root).not.toContain(readFamily("claude-5.5", "root/task-list.md").trim())

    const skills = withHostAudit(await Effect.runPromise(skillFiles("claude-5.6", generatedNote)))
    expect(skills.length).toBeGreaterThan(0)
    for (const { path, content } of skills)
      expect({
        path,
        same: readFileSync(join(PLUGIN, "skills", path), "utf8") === content,
      }).toEqual({ path, same: true })

    // The hooks inject the core from their bundle, where it is a string with escaped line breaks.
    const line = (family: Family) => {
      const rule = readFamily(family, "root/task-list.md")
        .split("\n")
        .find((text) => text.startsWith("Keep a task list"))
      return rule ?? "no such rule"
    }
    expect(line("claude-5.6")).not.toBe(line("claude-5.5"))
    const bundles = readdirSync(join(PLUGIN, "scripts"), { recursive: true })
      .map(String)
      .filter((path) => path.endsWith(".js"))
      .map((path) => readFileSync(join(PLUGIN, "scripts", path), "utf8"))
    expect(bundles.some((text) => text.includes(line("claude-5.6")))).toBe(true)
    expect(bundles.some((text) => text.includes(line("claude-5.5")))).toBe(false)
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

  test("the root agent holds each of the user's behavior rules once", () => {
    const content = agent("holyagent")?.content ?? ""
    for (const rule of [
      "Acknowledge a user message that arrives mid-turn with one short line",
      "mention, suggestion or capability question is not approval",
      'Put every question for the user (clarification, confirmation, approval, choice, missing fact, offer, a closing "want me to ...?") through AskUserQuestion',
      "Never work around an unresolved denial through another tool, script or link",
      "After an explicit user denial, stop that line of work",
      "that line is not the answer",
      "the session's task tools",
      "The final message ends on the report, with no question mark",
      "leave the full test suite, builds and repo-wide validation (lint, type-check, format check) to CI",
    ])
      expect({ rule, count: content.split(rule).length - 1 }).toEqual({ rule, count: 1 })
  })

  test("the root text states the rules that two sections once shared in one section only", () => {
    const content = rootWithSkills()
    for (const rule of [
      "one specialist, several or none can each be right",
      "Keep the brief out of context",
      "Do not poll or send status nudges",
      "Never force-push",
      "a harness demand for visible output after an empty reply",
      "Check once, on the final code",
      "Read the detail you need to verify the result",
    ])
      expect({ rule, count: content.split(rule).length - 1 }).toEqual({ rule, count: 1 })
    expect(content).not.toContain("Push only after the reviews accept")
  })

  test("the root prompt opens with the exact core the session-start hook injects, and the branch rule sits in that core once", () => {
    const content = agent("holyagent")?.content ?? ""
    const body = content.slice(content.indexOf("\n---\n\n") + "\n---\n\n".length)
    expect(body.startsWith(`${ROOT_CORE}\n\n`)).toBe(true)
    const rule = "Never work on a branch the platform assigns"
    expect({ rule, count: content.split(rule).length - 1 }).toEqual({ rule, count: 1 })
    expect(ROOT_CORE).toContain(rule)
    expect(sourceText("root", "version-control.md")).not.toContain("platform assigns")
  })

  test("the precedence has one source file that the root core and the specialist text embed, and every prompt carries it once", () => {
    const source = sourceText(PRECEDENCE_FILE.replace("../", "")).trim()
    expect(source).toContain("1. mergeability in the target repository")
    expect(source).toContain("2. user standards and project patterns;")
    expect(source).toContain("3. HolyAgent defaults;")
    expect(source).toContain("4. your own defaults.")
    expect(source).toContain("does not waive a rule that needs the user's approval")
    expect(ROOT_CORE_FILES).toContain(PRECEDENCE_FILE)
    expect(ROOT_CORE).toContain(source)
    expect(SPECIALIST_SECTIONS).toContain(PRECEDENCE_FILE)
    for (const name of ["holyagent", ...SPECIALISTS]) {
      const text = agent(name)?.content ?? ""
      expect({ agent: name, copies: text.split(source).length - 1 }).toEqual({
        agent: name,
        copies: 1,
      })
    }
    // No other source states the order, so there is nothing to keep in step with the shared file.
    for (const folder of ["root", "specialist"])
      for (const name of familyPaths(CLAUDE_FAMILY, folder))
        expect({
          name,
          states: sourceText(folder, name).includes("1. mergeability in the target repository"),
        }).toEqual({
          name,
          states: false,
        })
  })

  test("the writing rule has one source file that the root core and the specialist text embed, names its two readers and sets no rule of one command per call", () => {
    const source = sourceText(WRITING_FILE.replace("../", "")).trim()
    for (const part of [
      "the person following the work and the model that auto-approves actions, which approves only what it can read",
      "a list only for parallel items",
      "give commands plain paths, one step per line, readable over clever",
    ])
      expect({ part, found: source.includes(part) }).toEqual({ part, found: true })
    expect(source).not.toMatch(/one command (?:per|at a)|short commands/i)
    expect(ROOT_CORE_FILES).toContain(WRITING_FILE)
    expect(ROOT_CORE).toContain(source)
    expect(SPECIALIST_SECTIONS).toContain(WRITING_FILE)
    for (const name of ["holyagent", ...SPECIALISTS]) {
      const text = agent(name)?.content ?? ""
      expect({ agent: name, copies: text.split(source).length - 1 }).toEqual({
        agent: name,
        copies: 1,
      })
    }
  })

  test("the rule for state records has one source file that the root prompt, after its core, and the specialist text embed, says the state is shared and may be public and recommends no local mode", () => {
    const source = sourceText(RECORDS_FILE.replace("../", "")).trim()
    for (const part of [
      "is shared and may be public",
      "repository-relative paths",
      "no home, scratchpad or temp paths, and hardware, installed software or personal details only when the task needs them, and then generically (the capability, not the machine)",
      "a scratchpad path is local, so name the result, not the path",
      "a report may name a file the next role must open (a diff or log)",
      "Keep the user's task requirements in their words",
    ])
      expect({ part, found: source.includes(part) }).toEqual({ part, found: true })
    expect(source).not.toMatch(/local mode|warn|recommend/i)
    // The CLI enforces the home directory rewrite, so the text does not ask for it.
    expect(source).not.toContain("`~`")
    // It stays out of the core, which has to fit the session-start budget, and follows it directly.
    expect(ROOT_CORE_FILES).not.toContain(RECORDS_FILE)
    expect(ROOT_CORE).not.toContain(source)
    expect(ROOT_SECTIONS[ROOT_CORE_FILES.length]).toBe(RECORDS_FILE)
    expect(SPECIALIST_SECTIONS).toContain(RECORDS_FILE)
    for (const name of ["holyagent", ...SPECIALISTS]) {
      const text = agent(name)?.content ?? ""
      const records = name === "holyagent" ? source : conduct(name, RECORDS_FILE).trim()
      expect({ agent: name, copies: text.split(records).length - 1 }).toEqual({
        agent: name,
        copies: 1,
      })
    }
  })

  test("the search rule has one source file that the root prompt and every specialist embed once, with the rg path rule and the Bash fallback", () => {
    const source = sourceText(SEARCH_FILE.replace("../", "")).trim()
    for (const part of [
      "Grep and Glob",
      "through Bash with the machine's `rg`, `fd`, `grep` or `find`",
      "Always pass `rg` a path, for example `.`, because it waits on stdin without one",
    ])
      expect({ part, found: source.includes(part) }).toEqual({ part, found: true })
    expect(ROOT_SECTIONS).toContain(SEARCH_FILE)
    expect(ROOT_SECTIONS).not.toContain("search.md")
    expect(SPECIALIST_SECTIONS).toContain(SEARCH_FILE)
    expect(SPECIALIST_SECTIONS).not.toContain("search.md")
    for (const name of ["holyagent", ...SPECIALISTS]) {
      const text = agent(name)?.content ?? ""
      expect({ agent: name, copies: text.split(source).length - 1 }).toEqual({
        agent: name,
        copies: 1,
      })
      // The rule is not repeated in the working rules.
      expect({ agent: name, repeats: text.split("waits on stdin").length - 1 }).toEqual({
        agent: name,
        repeats: 1,
      })
    }
  })

  test("the code quality rules and the mergeability bar reach every specialist that writes or reviews code, and not a light reader or the root", () => {
    for (const name of SPECIALISTS) {
      const text = agent(name)?.content ?? ""
      const judges = judgesCode(name)
      expect({ name, quality: text.includes("## Code quality") }).toEqual({ name, quality: judges })
      expect({ name, merge: text.includes("A change is merge-ready when") }).toEqual({
        name,
        merge: judges,
      })
    }
    expect(agent("holyagent")?.content).not.toContain("## Code quality")
    expect(agent("holyagent")?.content).not.toContain("A change is merge-ready when")
    const rules = sourceText("specialist", CODE_QUALITY_SECTION)
    for (const part of [
      "Reuse existing code and instructions",
      "the occurrences enforce the same invariant and sharing makes the result simpler",
      "repeated I/O, quadratic loops over data that grows, unbounded memory, blocking calls on hot paths and redundant process spawns",
      "Skip micro-optimization that costs readability without a measured or obvious gain",
      "match the surrounding code, and let a comment give the reason",
      "Report duplication outside them as a note",
    ])
      expect({ part, found: rules.includes(part) }).toEqual({ part, found: true })
    // How a reviewer ranks a quality finding loads with the methods skill, not with every specialist.
    const findings = reference("reviewing")
    for (const part of [
      "duplication of logic or instructions that the change introduces, and a performance problem with its evidence",
      "A finding blocks only when the change also makes existing behavior or performance worse, fails a gate, breaks a stated repository rule or leaves a duplicate that already disagrees with its original",
      "otherwise it is optional, as is anything already on the base",
    ])
      expect({ part, found: findings.includes(part) }).toEqual({ part, found: true })
  })

  test("the code quality text owns the severity of duplication and performance findings, and the other texts do not restate it", () => {
    const sources = {
      mergeReady: sourceText("specialist", "merge-ready.md"),
      assignments: sourceText("root", "assignments.md"),
      // The review rules moved to the root-internal orchestration skill.
      orchestration: sourceText("skills", "orchestration", "SKILL.md"),
      mergeability: read(
        "packages/runtime/src/instructions/requirements/specialist",
        "merge-ready.md",
      )
        .split("\n")
        .filter((line) => !line.startsWith("- R-MERGE:"))
        .join("\n"),
    }
    for (const [name, text] of Object.entries(sources)) {
      expect({ name, found: /duplicat\w* (?:logic|code)|performance problem/.test(text) }).toEqual({
        name,
        found: false,
      })
    }
    expect(reference("reviewing")).toContain("whose severity Quality findings below gives")
    expect(sources.orchestration).toContain(
      "carry the severity the specialists' code quality rules give them",
    )
    for (const name of SPECIALISTS) {
      const text = agent(name)?.content ?? ""
      expect({
        agent: name,
        copies: text.toLowerCase().split("a finding blocks only when").length - 1,
      }).toEqual({ agent: name, copies: 0 })
    }
    expect(reference("reviewing").toLowerCase().split("a finding blocks only when")).toHaveLength(2)
  })

  test("the root text says what to do with an Assignment that assignment reports does not list", () => {
    // The workflow rules moved to a reference of the root-internal orchestration skill.
    const text = sourceText("skills", "orchestration", "references", "workflow-scripts.md")
    expect(text).toContain("does not list returned no result")
    expect(text).toContain(
      "close it with `--outcome errored` once the run has completed, without further confirmation",
    )
    expect(text).toContain("names the journal in its diagnostics")
    expect(text).toContain("`<transcript dir>/journal.jsonl`")
  })

  test("the root deletes branches only when the user asks and never proposes it or lists kept branches as work", () => {
    const content = (agent("holyagent")?.content ?? "").toLowerCase()
    for (const part of [
      "delete a branch, local or remote, merged or not, only when the user asks: branches keep history and references after a merge, and deleting is destructive",
      "do not pass `--delete-branch` (or the api equivalent) when merging",
      "leave a repository's own auto-delete-on-merge setting as it is",
      "do not propose deleting branches",
      "offer it as an askuserquestion option",
      "list kept branches as remaining work or cleanup in a report",
    ])
      expect({ part, found: content.includes(part) }).toEqual({ part, found: true })
    const requirement = REQUIREMENTS.split("\n").find((line) => line.startsWith("- R-BRANCH-KEEP:"))
    for (const part of [
      "they keep history and references after a merge",
      "only when the user asks",
      "after a merge, in the final report and in proposals",
      "do not pass --delete-branch when merging",
      "auto-delete-on-merge setting as it is",
      "remaining work or cleanup",
    ])
      expect({ part, found: requirement?.includes(part) }).toEqual({ part, found: true })
  })

  test("the root checks the current head, required protections and authorization before merging", () => {
    // Merge readiness, the method and the stack moved to the root-internal version-control skill;
    // the authorization and the recheck before a merge stay in the root.
    const root = (agent("holyagent")?.content ?? "").replace(/\s+/g, " ")
    for (const part of [
      "Merging, publishing, deploying, credentials, third-party messages, destructive steps and hosting-platform setting changes",
      "need user approval first",
      "merge only when the user's words authorize it",
      "Recheck head, approvals, checks and protections before merging",
      "PR that is not merge-ready stays unmerged, with what is missing reported",
      "a PR waiting for authorization or a readiness condition with its exact reason",
    ])
      expect({ part, found: root.includes(part) }).toEqual({ part, found: true })
    const content = rootWithSkills().replace(/\s+/g, " ")
    for (const part of [
      "A PR is merge-ready when, on its final head, the applicable CI and gates pass, the reviews the user or repository policy require are done, every review thread is addressed (fixed, or answered where replying is authorized), no repository merge requirement blocks it, and the code is good",
      "Judge that with one read of the whole PR diff on that head, in proportion to the risk: yours, or an independent review where Assignments and acceptance warrant one",
      "a later push costs a read of the delta only; fix blocking findings first, and a taste or optional finding never holds it",
      "Choose the repository method first",
      "retarget the next PR to the base, since its commits are no longer in the base's history: if the base's tree equals the merged PR's head tree, reconcile the next branch with `git merge -s ours <base>`",
      "a PR waiting for authorization or a readiness condition with its exact reason",
    ])
      expect({ part, found: content.includes(part) }).toEqual({ part, found: true })
    const babysit = ownedSkill("babysit")?.content
    expect(babysit).toContain(
      "once the current head and all applicable reviews and gates are ready",
    )
    expect(babysit).toContain(
      "the applicable CI and gates pass, the reviews the user or repository policy require are done, every bot and human review thread is addressed (fixed, or answered where replying is authorized), no repository merge requirement blocks it, and the code is good",
    )
    expect(babysit).toContain("A taste or optional finding never holds it")
    expect(babysit).not.toContain("merging still needs the user's approval")
    const requirements = REQUIREMENTS
    for (const id of ["R-NOASK", "R-MERGEWAIT", "R-MERGE-READY"])
      expect({ id, found: requirements.includes(`- ${id}:`) }).toEqual({ id, found: true })
  })

  test("the root asks only a question that passes one general test, with the common unnecessary questions as illustrations and the rules that say when to ask agreeing", () => {
    // The test and its illustrations moved to the root-internal asking-questions skill, which the
    // root loads before any question; the question tool rule stays in the root.
    const root = (agent("holyagent")?.content ?? "").replace(/\s+/g, " ")
    for (const part of [
      "load the `asking-questions` skill and follow it",
      "through AskUserQuestion, recommended option first",
      "Only when the host has no question tool, state each open decision in the report",
    ])
      expect({ part, found: root.includes(part) }).toEqual({ part, found: true })
    const content = (ownedSkill("asking-questions")?.content ?? "").replace(/\s+/g, " ")
    for (const part of [
      "A question is unnecessary when its answer would not change what you do, or when something already settles it",
      "the target repository's conventions",
      "a default that holyagent's rules or the repository define",
      "a fact a specialist can establish",
      "Ask only a question that passes this test",
      "These common questions fail the test",
      "whether or how to merge once the user's own words authorize it",
      "without one that covers it, the merge still needs their approval",
      "whether to push the reviewed work branches and open their PRs (Version control)",
      "whether to delete branches",
      "confirmation of a plan the user did not ask for",
      "whether to continue or to wait",
    ])
      expect({ part, found: content.includes(part) }).toEqual({ part, found: true })
    expect(rootWithSkills()).not.toContain("Ask only when the answer materially changes the result")
    const requirement = REQUIREMENTS
    expect(requirement).toContain("- R-NOASK:")
  })

  test("every specialist, reviewers included, is told never to change HEAD, a branch, the index or the working tree of a shared checkout", () => {
    const rule =
      "Never change HEAD, a branch, the index or the working tree of a checkout other workers share with git commands (`switch`, `restore`, `clean`, `add`, `rebase`, `cherry-pick`)"
    const alternatives =
      "`git show <sha>:<path>`, `git diff`, or `git archive <sha>` extracted into the scratchpad"
    for (const name of SPECIALISTS) {
      const text = agent(name)?.content ?? ""
      expect({ agent: name, rule: text.includes(rule) }).toEqual({ agent: name, rule: true })
      expect({ agent: name, alternatives: text.includes(alternatives) }).toEqual({
        agent: name,
        alternatives: true,
      })
    }
    expect(reference("code-review")).toContain("never `git checkout`")
    expect(agent("holyagent")?.content).not.toContain(rule)
  })

  test("the static root text holds no cloud identity guidance: the session-start hook adds it in a cloud session", () => {
    const content = rootWithSkills()
    for (const part of ["get_me", "vcs identity", "users.noreply.github.com"])
      expect({ part, found: content.includes(part) }).toEqual({ part, found: false })
    // The commit identity rule moved with the commit rules to the root-internal version-control skill.
    expect(ownedSkill("version-control")?.content).toContain(
      "commits use the configured git identity",
    )
  })

  test("the session reminder states each rule once and none that the core root rules hold", () => {
    const reminder = sourceText("session-reminder.md")
    for (const rule of [
      "Keep Intent and Assignment records current",
      "mid-turn",
      "mention is not authorization",
    ])
      expect({ rule, count: reminder.split(rule).length - 1 }).toEqual({ rule, count: 1 })
    for (const rule of [
      "AskUserQuestion",
      "update_plan",
      "After a denial, stop",
      "holyagent-cli vcs commit",
      "otherwise write only for decisions, blockers and the final report",
    ])
      expect({ rule, found: reminder.includes(rule) }).toEqual({ rule, found: false })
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

  test("the root carries the brief guidelines and the integration-base and task list defaults", () => {
    const text = agent("holyagent")?.content ?? ""
    expect(text).toContain("Keep a task list (the session's task tools, loaded first if deferred)")
    // The brief guidelines and the stack plan moved to the root-internal orchestration and
    // version-control skills.
    const skills = rootWithSkills()
    expect(skills).toContain("could a colleague with no context act on it?")
    expect(skills).toContain("Group work into PRs by reason to merge, not by change.")
    expect(skills).toContain("Stack only when the upper PR needs the lower one unmerged")
  })

  test("the root loads hillclimb for a measurable target among its opening rules and states the pr flags, and the orchestration skill holds the gate order and the lease for the full suite", () => {
    const text = (agent("holyagent")?.content ?? "").replace(/\s+/g, " ")
    for (const part of [
      "Load `hillclimb` before the first change for a stated target on a measurable outcome (time, size or count) or a request for something faster or smaller.",
      "vcs pr --base <b> --title <t> [--body-file <f>] [--update <n>]",
      "before the first full gate of a change in a repository with no CI",
    ])
      expect({ part, found: text.includes(part) }).toEqual({ part, found: true })
    const gates = sourceText("skills", "orchestration", "SKILL.md").replace(/\s+/g, " ")
    for (const part of [
      "run the build or generator task and the formatter that the change affects",
      "taking the task names from the project's manifest or task list, never a guess",
      "under the CLI's heavy-check lease (`lease run -- <command>`)",
      "ask through AskUserQuestion whether you may, and write it only on a yes",
    ]) {
      expect({ part, found: gates.includes(part) }).toEqual({ part, found: true })
      expect({ part, found: text.includes(part) }).toEqual({ part, found: false })
    }
    // The rule against wrapping a gate that takes the lease itself is gone.
    expect(gates).not.toContain("already takes the lease itself")
    // The trigger sits in the opening rules the session-start core carries, before the skill routing.
    expect(text.indexOf("Load `hillclimb` before the first change")).toBeLessThan(
      text.indexOf("Before changing anything, load `hillclimb`"),
    )
  })

  test("the language rule is stated by the root and the specialists, and nothing contradicts it", () => {
    const root = agent("holyagent")?.content ?? ""
    // One shared sentence carries the English rule for the root and every specialist; the language
    // of text to the user is the root's alone.
    const english =
      "instruction text and specialist reports in English unless the target repository's convention says otherwise"
    expect(root).toContain(english)
    expect(root).toContain("in the user's latest language")
    for (const name of SPECIALISTS) expect(agent(name)?.content).toContain(english)
    for (const file of generated.filter((f) => f.path.includes("/agents/")))
      expect(file.content).not.toMatch(
        /user's language|repository's language|in the user's most recent language/,
      )
  })

  test("the base agents leave the background to the launch, each on its tier's model and effort, with the conduct and the sections of its kind", () => {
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
      // Claude Code runs an agent in the background by default. The field would also win over
      // `run_in_background: false`, which a T3 Code thread needs.
      expect(frontmatter(text)).not.toContain("background:")
      // The cache lifetime is the user's `subagentPromptCacheTtl`, which setup defaults to 5 minutes.
      expect(frontmatter(text)).not.toContain("cacheTtl")
      expect(text).toContain(`You are the holyagent ${name} specialist.`)
      for (const section of SPECIALIST_SECTIONS)
        expect(text).toContain(conduct(name, section).trim())
    }
  })

  test("every specialist lists its tools, so it inherits no MCP tool or connector it does not name; only the readers keep the native web tools", () => {
    for (const name of SPECIALISTS) {
      const path = `agents/${name}.md`
      const kind = kindOfAgent(name)
      const head = frontmatter(agent(name)?.content ?? "")
      expect(head).not.toMatch(/Agent\(/)
      expect({ name, allowlist: /^tools:/m.test(head) }).toEqual({ name, allowlist: true })
      expect({ name, denylist: /^disallowedTools:/m.test(head) }).toEqual({
        name,
        denylist: false,
      })
      const mcp = allowedTools(path).filter((tool) => tool.startsWith("mcp__"))
      expect({ name, mcp }).toEqual({
        name,
        mcp: kind === "visual" || kind === "inspector" ? [...VISUAL_MCP] : [],
      })
      for (const web of NATIVE_WEB_TOOLS)
        expect({ name, web, withheld: withholds(path, web) }).toEqual({
          name,
          web,
          withheld: kind !== "reader",
        })
      const denied = deniedTools(path)
      expect(denied.some((tool) => tool.startsWith("mcp__"))).toBe(false)
      for (const tool of denied) expect(BUILTIN_TOOLS).toContain(tool)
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

  test("the review references audit a whole codebase from an explicit range and check library claims with a script, and every specialist reports every finding without a length limit", () => {
    for (const name of ["code-review", "security-review"])
      expect(reference(name)).toContain("A whole-codebase review names an explicit range")
    expect(reference("code-review")).toContain("A whole-codebase audit names an explicit range")
    // The security review points to the code-review reference for how to read the range.
    expect(reference("code-review")).toContain("git hash-object -t tree /dev/null")
    expect(reference("security-review")).toContain("the code-review reference says how to read one")
    expect(reference("code-review")).toContain("throwaway script under `/tmp`")
    // The review report rules load with the methods skill: every reviewer reads the router, which
    // names the reference, and no specialist carries the text in its always-loaded prompt.
    expect(reference("reviewing")).toContain(
      "every finding with its file and line, the concrete failure scenario and the fix, then what you checked and found fine, with no limit on the report's length",
    )
    expect(ownedSkill("methods")?.content).toContain("(references/reviewing.md)")
    for (const name of SPECIALISTS)
      expect(agent(name)?.content).not.toContain("with no limit on its length")
  })

  test("the root briefs a review with diff file and range and sends long logs to a file", () => {
    // Review briefs moved to the root-internal orchestration skill.
    const root = rootWithSkills()
    // The brief the CLI writes names the work tree, so the root adds only the diff file and range.
    // The writer saves no diff unasked, so its brief asks for one when a review is planned.
    for (const rule of [
      "require `diff-file` evidence saved at that path in its brief",
      "The review brief names the path of the diff file and the committed range, or says the work is not committed yet",
    ])
      expect({ rule, found: root.includes(rule) }).toEqual({ rule, found: true })
    expect(root).toContain("to a file and read a summary of it")
  })

  test("a read-only agent's Bash is for reading, every specialist is told so, and a reader has Bash and Monitor for it", () => {
    const rule =
      "A read-only agent's Bash is for reading: git read commands, search, and checks that write only build output, caches and `/tmp`."
    for (const name of SPECIALISTS) expect(agent(name)?.content).toContain(rule)
    for (const name of ["light-reader", "default-reader", "heavy-reader"]) {
      const tools = allowedTools(`agents/${name}.md`)
      expect(tools).toContain("Bash")
      expect(tools).toContain("Monitor")
    }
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

  test("the root runs on opus, and the research reference tells a reader to search with the native web tools", () => {
    expect(field(agent("holyagent")?.content ?? "", "model")).toBe("opus")
    const research = reference("research")
    expect(research).toContain("`WebSearch`")
    expect(research).toContain("`WebFetch`")
  })

  test("the root declares the effort setup writes for Opus, and a base agent declares its tier's for a launch that passes none", () => {
    expect(field(agent("holyagent")?.content ?? "", "effort")).toBe(ROOT_EFFORTS["claude-opus-5-6"])
    for (const name of SPECIALISTS)
      expect({ name, effort: field(agent(name)?.content ?? "", "effort") }).toEqual({
        name,
        effort: TIER_EFFORTS[tierOfAgent(name)],
      })
  })

  test("the root can act directly, avoids polling and uses the specialist routes when needed", () => {
    // The dispatch, launch and workflow steps moved to the root-internal orchestration skill.
    const text = rootWithSkills()
    for (const part of [
      "one specialist, several or none can each be right",
      "Keep the brief out of context",
      "`assignment close <id> --outcome <o> --report-file <path>`",
      "Start a single specialist, or several that do not belong together, with Agent",
      "paths for authorized direct edits or accepted Assignments",
      "Use an independent reviewer when task complexity, material risk, the user or repository policy warrants it",
      "Address optional changes only when materially useful and within scope",
      "A validated vulnerability introduced or worsened",
      "Do not poll or send status nudges",
      "A wake that changes nothing you would do",
      "each reread costs the whole context",
      "data, list or count corrections",
      "conflicts in tests or generated files",
      "a gate run, a build, a screenshot capture",
      "`holyagent-cli assignment reports <journal.jsonl>`",
      "`{ done: [ids] }`",
    ])
      expect({ part, found: text.includes(part) }).toEqual({ part, found: true })
    expect(text).not.toMatch(
      /Run no gates|one-entry workflow|one more repair round|cap on the report|read the image in the main thread|leave implementation to specialists|never implement/i,
    )
    expect(text).not.toContain("Read screenshots yourself")
  })

  test("the root picks a base agent by kind and tier, starts at the printed effort and goes up by choosing heavy, in natural guidance without numbers", () => {
    // The agent kinds, tiers and effort moved to the root-internal orchestration skill.
    const text = rootWithSkills()
    for (const part of [
      "Pick the base agent by what the task needs and how hard it is",
      "`holyagent:<tier>-<kind>`",
      "which is also the `agentType` of a workflow `agent()`",
      "Choose the tier by the task, not by your own model",
      "- `reader` cannot edit files",
      "- `writer` edits files inside its ownership paths",
      "- `visual` is a writer that also inspects renders",
      "- `inspector` inspects renders and reads files but neither edits nor runs commands",
      "It has no light tier",
      "- `light` takes bounded work whose result is easy to check",
      "- `default` takes ordinary work that needs judgment",
      "- `heavy` takes work that repays more thought",
      "`assignment dispatch` prints this tier for Reviewer.security",
      "Start each launch at the agent and effort `assignment dispatch` prints",
      "Go up when the work is open-ended",
      "when a miss is costly or when an attempt fell short, never from caution alone",
      "raising the effort of a `default` launch and choosing `heavy` are one decision",
      '`holyagent-cli assignment raise <id> --reason "<why>"`',
      "Delegate a piece when it is long enough or independent enough to repay opening another agent",
      "Delegated work that fits `light` runs on `light`",
      "Run several agents on the same open-ended question",
    ])
      expect({ part, found: text.includes(part) }).toEqual({ part, found: true })
    // The guidance names kinds of work, not benchmark scores, percentages or model numbers.
    const agents =
      sourceText("skills", "orchestration", "SKILL.md")
        .split("## Routes and agents")[1]
        ?.split(/^## /m)[0] ?? ""
    for (const routing of [sourceText("root", "routing.md"), agents]) {
      expect(routing.replaceAll("`ctx7`", "")).not.toMatch(/\d/)
      expect(routing).not.toMatch(/benchmark|score|percent|%|haiku|sonnet|opus/i)
    }
    expect(agents).toContain("Pick the base agent by what the task needs and how hard it is")
    expect(agents).not.toMatch(/fan bounded pieces out|goes to `light` agents/i)
    // The guard that once refused a launch on the root's own model is gone from the text.
    expect(text).not.toMatch(/launch on it states why|same model|Same model because/)
  })

  test("the root never works on a platform-assigned branch, asks when the conventional push is refused, and commits atomically with squash merge by default", () => {
    // Commit, stack and merge mechanics moved to the root-internal version-control skill, and the
    // parking rule to the asking-questions skill; the branch rule stays in the root core.
    const text = rootWithSkills()
    for (const part of [
      "Never work on a branch the platform assigns",
      "Before reading the repo for a change (convention files aside), check `git branch --show-current`",
      "on the base, default or an assigned branch, create the conventional branch by the `version-control` skill (a worktree in the cloud or for parallel work) and read, edit, commit and push only there",
      "If the push is refused, stop, report and ask through AskUserQuestion whether to push to the assigned branch",
      "a branch the user named as the work branch is not one",
      "never a default; park it when the user is away",
      "Name the work branch by the repository's convention (CONTRIBUTING, AGENTS.md, CLAUDE.md, else recent branches)",
      "without searching tags or remote refs",
      "commit with `holyagent-cli vcs commit -m <headline> [-m <body>] -- <paths…>`",
      "a decision the rules reserve for the user's answer (pushing to the platform-assigned branch, approvals) is parked, never defaulted",
      "never work around a refused push",
      "`exp/<experiment>/<type>/<change>` for work with no published version",
      "`release/<version>/<type>/<change>` when the repository has tags or releases",
      "Each commit on a branch is atomic",
      "a Conventional Commit",
      "Choose the repository method first, then the user’s choice, then HolyAgent’s squash default, with the PR title as the Conventional summary",
      "After a lower PR squash-merges, retarget the next PR to the base",
    ])
      expect({ part, found: text.includes(part) }).toEqual({ part, found: true })
    for (const part of [
      "use it as the work branch",
      "flags in `holyagent-cli vcs --help`",
      "Before the first commit, check `git branch --show-current`",
      "may have pushed",
      "cloud sessions may push only",
      "When the platform assigns a branch",
      "whether to open the PR from a branch that follows it",
    ])
      expect({ part, found: text.includes(part) }).toEqual({ part, found: false })
    expect(text).not.toContain("when the version workflow fits")
  })

  test("the removed skills are gone from the plugin, and the review references start with the built-in reviews", () => {
    const names = generated
      .filter(
        (file) =>
          file.path.startsWith(`${ROOT_PLUGIN_DIRECTORY}/skills/`) &&
          file.path.endsWith("/SKILL.md") &&
          !file.path.endsWith("/setup/SKILL.md"),
      )
      .map((file) => file.path.split("/").at(-2) ?? "")
      .toSorted()
    expect(names).toEqual(SKILLS)
    const codeReview = reference("code-review")
    for (const part of [
      "start a first review with the built-in `/code-review`",
      "At Exploration depth skip it too: one read of the range is the whole review",
      "`medium` at Routine or when the brief names no depth, `high` at Critical",
      "A re-review does not run it again: read the repair's diff",
      "At Critical depth, read the final head in full as well",
    ])
      expect({ part, found: codeReview.includes(part) }).toEqual({ part, found: true })
    // A re-review skips the whole-branch scan only while the repair adds no new attack surface, and
    // doubt runs it.
    for (const part of [
      "Start a first review with Claude Code's built-in `/security-review` in full",
      "A re-review reads the repair's diff and the affected trust boundary on the final head",
      "Run the built-in again only when the repair adds a source of input, a sensitive operation or a dependency, or when you cannot tell whether it does",
    ])
      expect({ part, found: reference("security-review").includes(part) }).toEqual({
        part,
        found: true,
      })
    for (const text of generated.map((file) => file.content))
      expect(text).not.toMatch(/`assignments` skill|grill-me|stacks-and-ci|continue-work/)
  })

  test("the root reads the base, the PR target and every non-work branch from the repository's conventions, hardcoding none", () => {
    // The stack plan moved to the root-internal version-control skill.
    const text = rootWithSkills().replace(/\s+/g, " ")
    for (const part of [
      "The base is the branch the conventions or the user name as the work's target, else the default branch",
      "supply only the remote and the default branch, so the base comes from the conventions or the user first",
      "verify real bases rather than inferring them from names; a target the repository's conventions or branch rules bar gives way to the permitted base",
      "The convention also decides any other branch the plan needs (an integration branch, where it is cut from and who cuts it)",
      "cut from the start the convention gives, carrying only that start, and pushed as part of this plan without asking (Precedence)",
      "Pushing commits onto an existing base needs the user's approval",
      "Creating and pushing a convention-named base the remote lacks is no such push.",
      "`git diff <target>...HEAD` (the PR's actual target: the base, or the lower PR in a stack)",
    ])
      expect({ part, found: text.includes(part) }).toEqual({ part, found: true })
    expect(text).not.toContain("git diff <base>...HEAD")
    // One definition of the base, in the identity rules that the session-start core carries.
    expect(text.split("as the work's target, else the default branch").length - 1).toBe(1)
    expect(sourceText("skills/methods/references/code-review.md")).not.toContain("<base>")
    expect(text).not.toMatch(/release\/\d|integration branch cut from main/)
  })

  test("no specialist preloads a skill: what a role always needs is fixed text in it", () => {
    for (const name of SPECIALISTS)
      expect(frontmatter(agent(name)?.content ?? "")).not.toContain("skills:")
  })

  test("the mergeability bar and the inspection rules are fixed text in exactly the agents that need them, once", () => {
    for (const { file, applies } of CONDITIONAL_SECTIONS) {
      for (const name of SPECIALISTS) {
        const section = Effect.runSync(
          embedMateriality(conduct(name, file), read(MATERIALITY_FILE), file),
        ).trim()
        const text = agent(name)?.content ?? ""
        expect({ file, agent: name, copies: text.split(section).length - 1 }).toEqual({
          file,
          agent: name,
          copies: applies(shapeOf(name)) ? 1 : 0,
        })
      }
      const section = sourceText("specialist", file).trim()
      expect({ file, root: agent("holyagent")?.content.includes(section) }).toEqual({
        file,
        root: false,
      })
    }
    // The bar and the quality rules reach every agent but the light readers, which explore, look
    // up and validate, and the inspectors, which judge a render, not code; the rules for changing
    // files only the agents that edit; the inspection rules only the agents that inspect renders.
    const reaching = (file: string) =>
      SPECIALISTS.filter((name) =>
        CONDITIONAL_SECTIONS.find((entry) => entry.file === file)?.applies(shapeOf(name)),
      ).toSorted()
    const judging = SPECIALISTS.filter(judgesCode).toSorted()
    expect(reaching(MERGE_READY_SECTION)).toEqual(judging)
    expect(reaching(CODE_QUALITY_SECTION)).toEqual(judging)
    // Observed in the generated prompts, not derived from the shape.
    const carrying = (phrase: string) =>
      SPECIALISTS.filter((name) => agent(name)?.content.includes(phrase)).toSorted()
    expect(
      carrying("A change is merge-ready when the repository's maintainer would merge it"),
    ).toEqual(judging)
    expect(carrying("Reuse existing code and instructions")).toEqual(judging)
    expect(reaching(WRITER_SECTION)).toEqual(
      SPECIALISTS.filter(
        (name) => kindOfAgent(name) === "writer" || kindOfAgent(name) === "visual",
      ).toSorted(),
    )
    expect(reaching(INSPECTION_SECTION)).toEqual(
      ["default-visual", "heavy-visual", "default-inspector", "heavy-inspector"].toSorted(),
    )
  })

  test("the read-only visual reviewer cannot write, edit or run commands, keeps the visual MCP tools and carries no writers section, in every agent it may launch as", () => {
    // None may be able to change the tree the reviewer judges.
    const agents = launchable("Reviewer.visual")
    expect(agents).toEqual(["default-inspector", "heavy-inspector"])
    for (const name of agents) {
      const writers = conduct(name, WRITER_SECTION).trim()
      const path = `agents/${name}.md`
      const text = agent(name)?.content ?? ""
      for (const tool of ["Write", "Edit", "NotebookEdit", "Bash", "PowerShell", "Monitor"])
        expect({ name, tool, withheld: withholds(path, tool) }).toEqual({
          name,
          tool,
          withheld: true,
        })
      // An allowlist: the visual MCP servers are named whole, since an allowlist drops the rest.
      for (const tool of VISUAL_MCP)
        expect({ name, tool, granted: allowedTools(path).includes(tool) }).toEqual({
          name,
          tool,
          granted: true,
        })
      expect({ name, writers: text.includes(writers) }).toEqual({ name, writers: false })
      expect({ name, found: text.includes("Write only inside your ownership paths") }).toEqual({
        name,
        found: false,
      })
      // It still inspects renders.
      expect(text).toContain("## Interface inspection")
    }
    // The visual writer keeps its write tools and its writers section, beside the same MCP tools.
    for (const name of launchable("Worker.visual")) {
      const path = `agents/${name}.md`
      for (const tool of ["Write", "Edit", "Bash"])
        expect({ name, tool, withheld: withholds(path, tool) }).toEqual({
          name,
          tool,
          withheld: false,
        })
      const writers = conduct(name, WRITER_SECTION).trim()
      expect({ name, writers: (agent(name)?.content ?? "").includes(writers) }).toEqual({
        name,
        writers: true,
      })
      expect(deniedTools(path).some((tool) => tool.startsWith("mcp__"))).toBe(false)
    }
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

  test("with no target record, an agent with a shell starts and stops one target and one without reports the inspection blocked", () => {
    for (const name of ["default-visual", "heavy-visual", "default-inspector", "heavy-inspector"]) {
      const text = agent(name)?.content ?? ""
      for (const rule of [
        "With no record named, an agent with a shell starts one target",
        "stops it when done, and puts its record in the report",
        "an agent without a shell reports the inspection as blocked",
        "start none beside it",
      ])
        expect({ name, rule, copies: text.split(rule).length - 1 }).toEqual({
          name,
          rule,
          copies: 1,
        })
    }
  })

  test("the visual reference sends the design guidance to the platform skill the criteria name, for building and for reviewing, and no agent prompt holds it", () => {
    for (const name of ["holyagent", ...SPECIALISTS])
      expect({ name, section: agent(name)?.content.includes("## Design guidance") }).toEqual({
        name,
        section: false,
      })
    const visual = reference("visual")
    // One section serves both building and reviewing.
    expect(visual.split("## Design guidance").length - 1).toBe(1)
    expect(visual).toContain("the platform design skill whose file your criteria name")
    expect(visual).toContain("checklist")
    expect(visual).not.toMatch(/frontend.design/i)
  })

  test("the platform design skills carry the design directives that the visual roles no longer embed", () => {
    const core = [
      "take the likeliest reading, state it at the top of your plan and build on it",
      "Let the subject supply the look",
      "accept visual risk when it earns its place",
      "settle the palette (a small named set, each color with a role)",
      "A local change to an existing design needs no plan",
      "Keep expressive elements that already serve the brief",
      "remove decoration that competes with the user’s task",
      "Numbers mark a real sequence",
      "An eyebrow over every heading, all-caps labels and labels that say nothing",
      "invent specific copy from the subject",
      '("Send invoice", not "Submit")',
      'the Duplicate button leads to a "Duplicated" confirmation',
      "each action carries one name from first label to confirmation",
      "An error states what happened and how to recover",
      "an empty state invites the first action",
      "keep the tone conversational and in step with the brand and its readers",
      "under reduced motion, movement becomes a fade or nothing",
      "Scale the captures to the change as the checklist says",
    ]
    const web = [
      "Fill the hero with what is most distinctive about the subject",
      "One family may carry both display and body when it suits the brief",
      "The Elements of Typographic Style",
      "A serif body face tolerates a somewhat longer measure",
      "never override each other's padding or margin",
      "entrance animations on every section",
      "a card-kit page",
      "picking out one word or phrase of a headline",
      "default-kit trimmings that show up regardless of subject",
      "Feedback motion earns its place by making the change visible",
      "The brief's own words win over this list",
      "a warm paper-cream ground",
    ]
    for (const name of ["web-design", "mobile-design", "desktop-design", "tui-design"]) {
      const text = read(`packages/integrations/claude/dist/holyagent/skills/${name}/SKILL.md`)
      for (const phrase of core)
        expect({ name, phrase, has: text.includes(phrase) }).toEqual({ name, phrase, has: true })
    }
    const skill = read("packages/integrations/claude/dist/holyagent/skills/web-design/SKILL.md")
    for (const phrase of web)
      expect({ phrase, has: skill.includes(phrase) }).toEqual({ phrase, has: true })
    for (const name of ["mobile-design", "desktop-design", "tui-design"]) {
      const text = read(`packages/integrations/claude/dist/holyagent/skills/${name}/SKILL.md`)
      for (const phrase of web)
        expect({ name, phrase, has: text.includes(phrase) }).toEqual({ name, phrase, has: false })
    }
    for (const word of [/\beyebrow/i, /Numbers mark a real sequence/, /fade or nothing/])
      expect({
        word: String(word),
        copies: skill.split("\n").filter((l) => word.test(l)).length,
      }).toEqual({
        word: String(word),
        copies: 1,
      })
  })

  test("specialists load routed skills when relevant without repeating it for the root", () => {
    const directive = CLAUDE_SKILLS.load
    // A reader's brief names its method files by path, so a reader is routed no skill.
    for (const name of SPECIALISTS)
      expect({ name, routed: agent(name)?.content.includes(directive) }).toEqual({
        name,
        routed: kindOfAgent(name) !== "reader",
      })
    expect(agent("holyagent")?.content).not.toContain(directive)
  })

  test("each agent description stands alone, without pointing at text below it", () => {
    for (const name of SPECIALISTS)
      expect({
        agent: name,
        points: /\b(below|above)\b/.test(field(agent(name)?.content ?? "", "description") ?? ""),
      }).toEqual({ agent: name, points: false })
  })

  test("each base agent description names only work its kind can do, and the heavy ones say they are for work that needs more thought", () => {
    const edits = /implementation|integration|debugging|mechanical edit|build or an operational/i
    for (const base of BASE_AGENTS) {
      const description = field(agent(base.name)?.content ?? "", "description") ?? ""
      expect({ name: base.name, starts: /^Use (only )?for /.test(description) }).toEqual({
        name: base.name,
        starts: true,
      })
      expect({ name: base.name, tier: description.startsWith("Use only for") }).toEqual({
        name: base.name,
        tier: base.tier === "heavy",
      })
      expect(description).not.toContain("Use for only")
      expect(description).toContain(
        {
          light: "Runs on sonnet, the cheaper model;",
          default: "Runs on opus;",
          heavy: "Runs on opus like default, at a higher effort;",
        }[base.tier],
      )
      if (base.kind === "reader")
        expect({ name: base.name, edits: edits.test(description) }).toEqual({
          name: base.name,
          edits: false,
        })
    }
  })

  test("hillclimb goes only to the agents that change files and never to a reader or an inspector, and the root's dispatch step leaves effort to the routing text", () => {
    for (const base of BASE_AGENTS) {
      const text = agent(base.name)?.content ?? ""
      const changes = base.kind === "writer" || base.kind === "visual"
      expect({ name: base.name, hillclimb: text.includes("`holyagent:hillclimb`") }).toEqual({
        name: base.name,
        hillclimb: changes,
      })
    }
    // The dispatch steps moved to the root-internal orchestration skill, beside the routes.
    const dispatch = sourceText("skills", "orchestration", "SKILL.md")
    expect(dispatch).toContain("Use its agent; pass `effort` as Routes and agents says")
    expect(dispatch).not.toContain("its agent, effort")
  })

  test("the dev-server skill explains its render-target trigger and covers platforms, blockers and owner-only stop", () => {
    const skill = ownedSkill("dev-server")?.content
    expect(skill).toBeDefined()
    expect(field(skill ?? "", "name")).toBe("dev-server")
    expect(field(skill ?? "", "description")).toContain(
      "when visual work needs something running to look at",
    )
    expect(field(skill ?? "", "description")).toContain("capturable render target")
    for (const part of [
      "Worker.operations",
      "## Detect",
      "## Target record",
      "the detected stack with its signal",
      "the supported variants, each with its set and reset commands and current value",
      "the owner and process group, the stop command, and what stopping cleans up",
      "unique to this work",
      "start none of its own",
      // The root stops what the work started, without an agent, and never a target someone else owns.
      "stop the target yourself with its recorded stop command, whoever started it for this work",
      "a target the record marks as reused belongs to someone else and stays running",
      "- Web:",
      "- Terminal UI:",
      "- Linux desktop:",
      "- Android:",
      "- iOS:",
      "- macOS and Windows desktop:",
      "interchangeable example",
      "check each against the installed one",
      "reports it blocked with the reason and what would unblock it",
      "a web build of a native app is not the native render",
    ])
      expect({ part, found: skill?.includes(part) }).toEqual({ part, found: true })
    expect(read("packages/integrations/claude/dist/holyagent/skills/dev-server/SKILL.md")).toBe(
      skill ?? "",
    )
    // The root puts the record and the path of this file in a brief, since a specialist is routed
    // the methods skill, not this one; the claims about the old roles' tools are gone.
    expect(skill).not.toContain("It cannot call Skill")
    expect(skill).not.toContain("Reviewer.visual has no shell")
    const operations = reference("operations")
    // The operations reference points to the dev-server skill, which holds the blocked report.
    for (const part of ["the target record", "report a blocked target"])
      expect({ part, found: operations.includes(part) }).toEqual({ part, found: true })
    expect(reference("visual")).toContain(
      "the target record in your criteria, never from a bare URL",
    )
    for (const name of ["default-visual", "heavy-visual", "default-inspector", "heavy-inspector"])
      expect({
        name,
        found: agent(name)?.content.includes("A named target that is down is blocked too"),
      }).toEqual({ name, found: true })
  })

  test("the root arbitrates specialist evidence without sending the arbitration body to specialists", () => {
    // The arbitration rules moved to the root-internal orchestration skill, which the root loads
    // and no specialist receives.
    expect(agent("holyagent")?.content).not.toContain("## Evidence arbitration")
    const root = ownedSkill("orchestration")?.content ?? ""
    expect(root.match(/^## Evidence arbitration$/gm)).toHaveLength(1)
    for (const phrase of [
      "Match proof to the finding",
      "scope, inspected revision or base/head range, severity and evidence",
      "Unknown or skipped check is not a pass",
      "comparable runs on a stated baseline and workload",
      "viewport, interaction and visible result",
      "prefer the authoritative source",
      "re-derive numbers before",
      "a reproduction shows the cause and the fix makes the reproduction pass",
    ])
      expect(root).toContain(phrase)
    for (const name of SPECIALISTS)
      expect(agent(name)?.content).not.toContain("## Evidence arbitration")
    expect(generated.some(({ path }) => path.endsWith("/evidence-judging/SKILL.md"))).toBe(false)
  })

  test("root visual guidance gates the first visual dispatch and requires acceptance of final captures", () => {
    const root = agent("holyagent")?.content ?? ""
    // The root names visual work and says when it needs `dev-server`, which holds the rules.
    expect(root).toContain(
      "Load the HolyAgent `dev-server` skill as well when a specialist builds or reviews the visual work",
    )
    const visual = ownedSkill("dev-server")?.content ?? ""
    for (const part of [
      // The builder's own baseline and a sample of the final captures replace a collector agent and
      // a read of every image.
      "Whoever builds the change captures the original render before the first edit",
      "so no separate collector runs",
      "require those baseline captures as evidence in its brief",
      "the captures behind each finding plus the narrowest and the widest final capture of each item",
      "Your final pass decides visual acceptance",
      "A report alone cannot establish a visual pass",
      "If captures are missing or unviewable, request them",
      "`web-design`, `mobile-design`, `desktop-design` or `tui-design`",
      "judge the changed final captures",
    ])
      expect({ part, found: visual.includes(part) }).toEqual({ part, found: true })
    expect(generated.some(({ path }) => path.endsWith("/visual-judging/SKILL.md"))).toBe(false)
    // The platform skill reaches both specialists by a literal path: the dispatch rules, in the
    // root-internal orchestration skill that the root body and the session-start core both point
    // to, say a brief names a plugin file by its absolute path and where the plugin folder is read
    // from; the skill points to them and does not repeat why.
    for (const text of [root, ROOT_CORE])
      expect(text).toContain(
        "the `orchestration` skill holds the dispatch, launch, record and close steps",
      )
    for (const part of [
      "Name plugin files by literal absolute path",
      "the directory above `scripts/`",
    ])
      expect({ part, found: ownedSkill("orchestration")?.content.includes(part) }).toEqual({
        part,
        found: true,
      })
    const render = reference("visual")
    expect(render).toContain("read that file")
    expect(render).toContain("List the paths of the final captures you judged from")
    expect(render).toContain("captures that the builder or the operations worker saved")
    const devServer = ownedSkill("dev-server")
    for (const name of ["web-design", "mobile-design", "desktop-design", "tui-design"])
      expect({ name, found: devServer?.content.includes(`\`${name}\``) }).toEqual({
        name,
        found: true,
      })
    expect(field(devServer?.content ?? "", "description")).toContain(
      "a terminal UI, a desktop app, or an Android or iOS app",
    )
  })

  test("each role's agent runs on the model of its tier, and only the security review maps to heavy: the root picks it per launch for the rest", () => {
    for (const route of ROUTES) {
      const text = agent(route.baseAgent)?.content ?? ""
      expect({ agent: route.agent, model: field(text, "model") }).toEqual({
        agent: route.agent,
        model: TIER_MODELS[route.tier],
      })
      expect({ agent: route.agent, base: route.baseAgent }).toEqual({
        agent: route.agent,
        base: `${route.tier}-${route.agentKind}`,
      })
      expect(route.tier === "heavy").toBe(route.roleTask === "Reviewer.security")
    }
    expect(field(agent(routeFor("Reviewer.artifact").baseAgent)?.content ?? "", "model")).toBe(
      "opus",
    )
    expect(field(agent(routeFor("Reviewer.audit").baseAgent)?.content ?? "", "model")).toBe(
      "sonnet",
    )
    for (const id of ["R-ROUTE", "R-TIERS", "R-EFFORT"])
      expect({ id, found: REQUIREMENTS.includes(`- ${id}:`) }).toEqual({ id, found: true })
  })

  test("task-specific guidance stays out of the root prompt until its situation applies", () => {
    const root = agent("holyagent")?.content ?? ""
    const extracted: Record<string, ReadonlyArray<string>> = {
      babysit: [
        "Record repository, ref, exact SHA",
        "Use a supported watcher or a completion notification with bounded waits",
        "a skipped check proves nothing",
        "A green build is not publication",
        "required approvals and reviews, external findings, unresolved threads and mergeability",
        "Revalidate affected checks and reviews when the head or base changes",
        "Use that exact merge or squash SHA for post-merge CI",
      ],
      "instruction-writing": [
        "US English",
        "prompting guidance",
        "Length, token and time budgets belong to the harness",
        "`/doctor prompt-audit`",
        "`<example>` tags",
      ],
      // The root-internal skills that took the root's orchestration, version-control and asking detail.
      orchestration: [
        "Serialize only for a real dependency",
        "Keep the brief out of context",
        "## Evidence arbitration",
        "could a colleague with no context act on it",
      ],
      "version-control": [
        "A PR is merge-ready when",
        "Each commit on a branch is atomic",
        "Group work into PRs by reason to merge, not by change.",
      ],
      "asking-questions": [
        "A question is unnecessary when",
        "These common questions fail the test",
        "Incorporate free-form answers",
      ],
      "state-mode": [
        "set the mode with `holyagent-cli state mode <mode>`",
        "`git ls-files .holyagent ':!.holyagent/config.json'`",
        "in one shared worktree",
        "Never read or edit the record files under `.holyagent/`",
        "`holyagent-cli state sync`",
      ],
    }
    expect(ROOT_SECTIONS).not.toContain("visual.md")
    expect(ROOT_SECTIONS).not.toContain("ci.md")
    for (const [name, parts] of Object.entries(extracted)) {
      const skill = ownedSkill(name)?.content
      expect({ name, generated: skill !== undefined }).toEqual({ name, generated: true })
      expect(field(skill ?? "", "name")).toBe(name)
      expect(field(skill ?? "", "description")).toBeTruthy()
      for (const part of parts) {
        expect({ name, part, inSkill: skill?.includes(part) }).toEqual({
          name,
          part,
          inSkill: true,
        })
        expect({ name, part, inRoot: root.includes(part) }).toEqual({ name, part, inRoot: false })
      }
    }
    // The orchestration skill keeps the full-task rule for briefs; the real-check rule for an
    // outside agent lives in the instruction-writing skill, which the host lists by description.
    expect(ownedSkill("instruction-writing")?.content).toContain(
      "Require one real check against clear criteria before",
    )
  })

  test("no agent says 'Respond tersely.', since every tier runs a 5.6 model", () => {
    const agents = generated.filter((file) => file.path.includes("/agents/"))
    expect(agents).toHaveLength(1 + SPECIALISTS.length)
    for (const file of agents) {
      const name = file.path.split("/").at(-1)?.replace(/\.md$/, "") ?? ""
      expect({ name, terse: /respond tersely/i.test(read(file.path)) }).toEqual({
        name,
        terse: false,
      })
    }
    expect(ROOT_CORE).not.toMatch(/respond tersely/i)
  })

  test("no agent is asked for a short report, a repair limit nobody sets or a merge without approval", () => {
    for (const name of SPECIALISTS) {
      const text = agent(name)?.content ?? ""
      expect({ name, compact: /compact report/i.test(text) }).toEqual({ name, compact: false })
      expect(text).toContain("give every change, finding, failure and assumption in full")
    }
    expect(reference("reviewing")).toContain("with no limit on the report's length")
    expect(reference("visual")).toContain("until the inspection is clean")
    expect(reference("visual")).not.toMatch(/repair round|its limit/)
    expect(ownedSkill("asking-questions")?.content).not.toMatch(/whether or how to merge(?! once)/)
  })

  test("the 5.6 text keeps short work with the root and leaves out advice the models follow unprompted", () => {
    const root = agent("holyagent")?.content ?? ""
    expect(root).toContain("A check of a few calls stays yours")
    expect(root).not.toContain("Run no probe")
    expect(root).toContain(
      "Answer a question about the code, or about the documentation of a library, tool or product (Claude Code's included), yourself when a few calls settle it",
    )
    const devServer = ownedSkill("dev-server")?.content ?? ""
    expect(devServer).toContain(
      "For direct visual work, detect, start and stop the target yourself",
    )
    expect(devServer).toContain(
      "When several specialists share it, start it yourself or dispatch Worker.operations to",
    )
    expect(devServer).toContain("A single Worker.visual whose brief names no target starts its own")
    const web = ownedSkill("web-design")?.content ?? ""
    expect(web).toContain("an entry for each axis the change can affect")
    expect(web.slice(web.indexOf("## Refuse list"))).toContain("pill-shaped buttons")
    expect(web).toContain("a distinctive, lively character")
    expect(web).not.toMatch(/chance to try something new|reach for every time/)
    const catchUp = ownedSkill("catch-up")?.content ?? ""
    expect(catchUp).not.toMatch(/15 seconds|four short lines/)
    for (const label of ["What it is", "Where it stands", "What is left", "Next step"])
      expect(catchUp).toContain(`- ${label}:`)
    expect(reference("debugging")).not.toContain("one variable at a time")
    const writing = ownedSkill("instruction-writing")?.content ?? ""
    expect(writing).toContain("S56 Sonnet 5.6, O56 Opus 5.6")
    expect(writing).not.toMatch(/three to five|three rules/)
  })

  test("the root and every specialist stop only a process they started and never free a taken port by force", () => {
    for (const name of ["holyagent", ...SPECIALISTS]) {
      const text = agent(name)?.content ?? ""
      expect({
        name,
        own: text.includes("Stop only a process you started, by the id you recorded"),
        port: text.includes("When a port is taken, use another one"),
      }).toEqual({ name, own: true, port: true })
    }
  })

  test("Claude Code gets its own prompt audit, and Pi and Codex keep the audit section", async () => {
    const file = "instruction-writing/SKILL.md"
    const dist = "packages/integrations"
    for (const path of [
      `${dist}/claude/dist/holyagent/skills/${file}`,
      `${dist}/claude/dist/prompting/skills/${file}`,
    ]) {
      const text = read(path)
      expect({ path, section: text.includes("## Auditing instructions") }).toEqual({
        path,
        section: false,
      })
      expect(text).toContain("`/doctor prompt-audit`")
      expect(text).toContain("## Repository instructions")
      // The skill holds no audit criteria here, so its description promises none.
      expect(field(text, "description")).toContain(
        "with the host's own prompt audit where it has one",
      )
      expect(field(text, "description")).not.toMatch(/criteria/)
    }
    const others = [
      ...readdirSync(join(ROOT, dist, "pi/dist/skills")).map((family) =>
        read(dist, "pi/dist/skills", family, file),
      ),
      read(dist, "pi/dist-standalone/skills", file),
      ...codexMarketplaceFiles()
        .filter(({ path }) => path.endsWith(`/skills/${file}`))
        .map(({ content }) => content),
      // A Pi build on a Claude model takes the shared generator's text, not this plugin's.
      ...(await Effect.runPromise(skillFiles(CLAUDE_FAMILY, generatedNote)))
        .filter(({ path }) => path === file)
        .map(({ content }) => content),
    ]
    expect(others.length).toBeGreaterThan(4)
    for (const text of others) {
      expect(text).toContain("## Auditing instructions")
      expect(text).not.toContain("/doctor prompt-audit")
    }
  })

  test("a skill without the audit section fails the build instead of shipping unchanged", () => {
    expect(() =>
      withHostAudit([{ path: "instruction-writing/SKILL.md", content: "# Writing\n" }]),
    ).toThrow('no "Auditing instructions" section')
  })

  test("the root and every specialist with routed skills load them proactively, not on demand", () => {
    const agents = generated.filter((file) => file.path.includes("/agents/"))
    const root = agents.find((file) => file.path.endsWith("/agents/holyagent.md"))?.content ?? ""
    expect(root).toContain("load that skill by name before acting on that part of the work")
    expect(root).toContain("without waiting for the user to name it")
    expect(root).toContain("name it in that specialist's brief")
    expect(root).not.toMatch(/on demand/i)
    const routed = agents.filter(
      (file) =>
        !file.path.endsWith("/agents/holyagent.md") &&
        file.content.includes("Load the relevant skill with the Skill tool"),
    )
    const names = routed.map((file) => file.path.split("/").at(-1))
    expect(names).toContain("default-visual.md")
    expect(names).toContain("default-writer.md")
    for (const file of routed)
      expect({
        path: file.path,
        proactive: file.content.includes(
          "when your Assignment enters its situation, before acting on that part of the work and without waiting for the brief to name it",
        ),
      }).toEqual({ path: file.path, proactive: true })
  })

  test("the root can stop a running agent or workflow, and only the root", () => {
    expect(withholds("agents/holyagent.md", "TaskStop")).toBe(false)
    for (const name of SPECIALISTS) expect(withholds(`agents/${name}.md`, "TaskStop")).toBe(true)
    const dispatch = sourceText("root", "dispatch.md")
    expect(dispatch).toContain("Honor cancellation or loss of authorization promptly")
    expect(dispatch).toContain("Let valid work finish when repair costs less than a restart")
    expect(dispatch).toContain("Close stopped work with `--outcome stopped`")
    expect(dispatch).not.toMatch(/no polling, steering or stopping/)
    expect(REQUIREMENTS).not.toContain("steering or stopping")
  })

  test("the guide gaps are each stated once, in the file that owns them, and in exactly the agents and skills that need them", () => {
    const once = (text: string, phrase: string) => text.split(phrase).length - 1
    const specialists = SPECIALISTS.map((name) => `agents/${name}.md`)
    // The generated agent and skill files that hold the phrase, with how often each holds it.
    const holders = (phrase: string) =>
      generated
        .filter((file) => file.path.includes("/agents/") || file.path.includes("/skills/"))
        .map((file) => ({
          file: /(?:agents|skills)\/.*$/.exec(file.path)?.[0] ?? file.path,
          copies: once(file.content, phrase),
        }))
        .filter(({ copies }) => copies > 0)
        .toSorted((a, b) => (a.file < b.file ? -1 : 1))
    // Each gap: the source file that owns the phrase and every generated file that may hold it.
    // The root has its own mistaken-request rule, checked separately below.
    const gaps: ReadonlyArray<readonly [string, string, string, ReadonlyArray<string>]> = [
      [
        "G1",
        "root/task-list.md",
        "Finish authorized work through verification",
        ["agents/holyagent.md"],
      ],
      ["G2", "root/user-messages.md", "asks for ideas, options or a plan", ["agents/holyagent.md"]],
      [
        "G3",
        "skills/methods/references/instruction-text.md",
        "filler sections, redundant summaries or boilerplate",
        ["skills/methods/references/instruction-text.md"],
      ],
      [
        "G4",
        "shared/records.md",
        "or a better approach exists, say so briefly",
        [...specialists, "agents/holyagent.md"],
      ],
    ]
    for (const [gap, path, phrase, files] of gaps) {
      expect({ gap, count: once(sourceText(path), phrase) }).toEqual({ gap, count: 1 })
      expect({ gap, holders: holders(phrase) }).toEqual({
        gap,
        holders: files.toSorted().map((file) => ({ file, copies: 1 })),
      })
    }
  })

  test("the root states its own mistaken-request and no-filler rules once, each mapped to a requirement", () => {
    const root = agent("holyagent")?.content ?? ""
    const once = (text: string, phrase: string) => text.split(phrase).length - 1
    expect(once(root, "continue as requested if feasible and authorized")).toBe(1)
    expect(once(root, "free of filler, redundant summaries and boilerplate")).toBe(1)
    const requirements = REQUIREMENTS
    expect(requirements).toContain("- R-FLAG:")
    expect(requirements).toContain("- R-NOFILLER:")
  })

  test("the rules for changing files reach the agents that edit only, and every specialist can report a broken environment", () => {
    for (const name of SPECIALISTS) {
      const rules = conduct(name, WRITER_SECTION).trim()
      const text = agent(name)?.content ?? ""
      const writes = kindOfAgent(name) === "writer" || kindOfAgent(name) === "visual"
      expect({ agent: name, copies: text.split(rules).length - 1 }).toEqual({
        agent: name,
        copies: writes ? 1 : 0,
      })
      // What only a writer can use stays out of the read-only prompts, wherever it was written.
      if (!writes)
        for (const rule of ["Write only inside your ownership paths", "End by saving `git diff"])
          expect({ agent: name, rule, found: text.includes(rule) }).toEqual({
            agent: name,
            rule,
            found: false,
          })
      expect({ agent: name, env: text.includes("Never work around it silently") }).toEqual({
        agent: name,
        env: true,
      })
    }
  })

  test("the writing bar for instruction text is in the instruction-text reference once, and in no agent prompt", () => {
    const bar = sourceText("skills/methods/references", "instruction-text.md")
    const rule = "State each rule once, where it is needed"
    expect(bar.split(rule).length - 1).toBe(1)
    expect(reference("instruction-text")).toContain(rule)
    for (const name of SPECIALISTS)
      expect({ agent: name, found: agent(name)?.content.includes(rule) }).toEqual({
        agent: name,
        found: false,
      })
  })

  test("the context-file rule is in the instruction-text reference and the instruction-writing skill only, convention first", () => {
    const rule = "codebase overviews"
    for (const name of ["holyagent", ...SPECIALISTS])
      expect({ agent: name, rule: agent(name)?.content.includes(rule) }).toEqual({
        agent: name,
        rule: false,
      })
    const text = reference("instruction-text")
    expect(text).toContain(rule)
    expect(text).toContain("The repository's own convention for context files comes first")
    expect(text).toContain("only when the user ask")
    const skill = ownedSkill("instruction-writing")
    expect(skill?.content).toContain("tree listings, versions, PR status")
    expect(skill?.content).toContain("Respect explicit project conventions")
    expect(skill?.content).toContain("keep existing user files unless an authorized edit")
    expect(skill?.content).toContain("Use `AGENTS.md` as the canonical file")
    const requirements = REQUIREMENTS
    // The requirement states the rule once; it no longer carries the study citation.
    expect(requirements).toContain("Keep startup context minimal")
  })

  test("the mergeability table names exactly the dimensions the runtime stores", () => {
    const table = sourceText("specialist", "merge-ready.md")
      .split("\n")
      .filter((line) => line.startsWith("| ") && !line.startsWith("| Dimension"))
      .map((line) => line.split("|")[1]?.trim() ?? "")
      .filter((name) => /^[a-z][a-z-]*$/.test(name))
    expect(table).toEqual([...Dimension.literals])
  })

  test("the hooks, signing and history rewrite rules have one source file that the root prompt embeds once, after its version-control rules", () => {
    const rules = sourceText(HISTORY_RULES_FILE.replace("../", "")).trim()
    expect(ROOT_SECTIONS.indexOf(HISTORY_RULES_FILE)).toBe(
      ROOT_SECTIONS.indexOf("version-control.md") + 1,
    )
    const root = agent("holyagent")?.content ?? ""
    expect(root.split(rules).length - 1).toBe(1)
    // They follow the line that introduces them at the end of the version-control rules, which
    // keep them in the root while the other commit mechanics moved to the version-control skill.
    expect(root.slice(0, root.indexOf(rules))).toMatch(
      /\nAt every commit, with or without the skill:\n$/,
    )
    for (const name of SPECIALISTS)
      expect({ agent: name, holds: agent(name)?.content.includes(rules) }).toEqual({
        agent: name,
        holds: false,
      })
    // The root's own version-control file leaves them to the shared file.
    for (const line of rules.split("\n"))
      expect(sourceText("root", "version-control.md")).not.toContain(line.slice(2))
  })

  test("the agent counts in the manifests and the docs are the base agents' and the route table's", () => {
    const words = [
      "one",
      "two",
      "three",
      "four",
      "five",
      "six",
      "seven",
      "eight",
      "nine",
      "ten",
      "eleven",
      "twelve",
      "thirteen",
      "fourteen",
      "fifteen",
      "sixteen",
      "seventeen",
      "eighteen",
      "nineteen",
      "twenty",
    ]
    const word = words[ROUTES.length - 1]
    const baseWord = words[BASE_AGENTS.length - 1]
    expect(DESCRIPTION).toContain(` ${baseWord} tiered base agents `)
    for (const path of [
      "packages/integrations/claude/dist/holyagent/.claude-plugin/plugin.json",
      MARKETPLACE_PATH,
    ])
      expect(read(path)).toContain(DESCRIPTION)
    // Every count of the roster that a page states, in words or digits, is the route table's.
    const counted = (nouns: string) =>
      new RegExp(`\\b(${[...words, "\\d+"].join("|")}) (?:${nouns})\\b`, "gi")
    const count = counted("specialists|route agents|agent names")
    const baseCount = counted("base agents|tiered base agents")
    const pages = [
      "README.md",
      "docs/README.md",
      "docs/reference/decisions.md",
      "docs/maintain/development.md",
      "docs/guide/hooks.md",
      "docs/pi/claude-parity.md",
    ]
    for (const path of pages) {
      const wrong = [...read(path).matchAll(count)]
        .map((match) => match[1]?.toLowerCase())
        .filter((found) => found !== word && found !== String(ROUTES.length))
      expect({ path, wrong }).toEqual({ path, wrong: [] })
      const wrongBase = [...read(path).matchAll(baseCount)]
        .map((match) => match[1]?.toLowerCase())
        .filter((found) => found !== baseWord && found !== String(BASE_AGENTS.length))
      expect({ path, wrongBase }).toEqual({ path, wrongBase: [] })
    }
  })

  test("agent files sit where the plugin expects them", () => {
    // The folder is joined with the platform's separator; the plugin and git expect it with `/`.
    expect(toPosix(AGENTS)).toBe("packages/integrations/claude/dist/holyagent/agents")
    expect(
      toPosix(
        win32.join("packages", "integrations", "claude", "dist", "holyagent", "agents"),
        "\\",
      ),
    ).toBe("packages/integrations/claude/dist/holyagent/agents")
  })
})

test("Claude agents name owned skills for the Skill tool and the host lists them natively", () => {
  const root = agent("holyagent")?.content ?? ""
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
    expect({
      name,
      conditional: /what an interface renders and the brief names no design file/.test(prompt),
    }).toEqual({ name, conditional: designs })
    // The dev-server skill is the root's: a specialist gets the target record in its brief.
    expect(prompt).not.toContain(CLAUDE_SKILLS.reference("dev-server"))
    // The brief names the method files by path, so no agent goes through the methods router.
    expect(prompt).not.toContain(CLAUDE_SKILLS.reference("methods"))
    expect(prompt).toContain("the files the brief names under Method")
    expect(withholds(`agents/${name}.md`, "Skill")).toBe(false)
    // The method of a kind of work and the library documentation rules are references, not prompt text.
    expect(prompt).not.toContain("## Library documentation")
    expect(prompt).not.toContain("# HolyAgent workflow")
  }
  expect(root).not.toContain("holyagent-workflow")
  expect(root).not.toContain("/SKILL.md")
  expect(root).not.toContain("## Library documentation")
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
