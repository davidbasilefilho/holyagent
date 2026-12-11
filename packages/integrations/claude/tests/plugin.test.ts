import { describe, expect, test } from "bun:test"
import { existsSync, readdirSync, readFileSync } from "node:fs"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, normalize, win32 } from "node:path"

import { $ } from "bun"
import { Effect } from "effect"

import { LOCKFILE, VERSION_COPIES } from "../../../../scripts/bump-version.ts"
import { CLOUD_SETUP_COMMAND } from "../../../core/src/setup/settings.ts"
import { CHILD_TOOL_MATCHER } from "../../../runtime/src/cli/cloud-children.ts"
import { Dimension } from "../../../runtime/src/domain/assignment.ts"
import { toPosix } from "../../../runtime/src/domain/paths.ts"
import { ROUTES } from "../../../runtime/src/domain/route.ts"
import {
  PRECEDENCE_FILE,
  ROOT_CORE,
  ROOT_CORE_FILES,
} from "../../../runtime/src/instructions/claude-5.5/root-core.ts"
import { REQUIREMENT_COVERAGE } from "../../../runtime/src/instructions/coverage.ts"
import { roleFolder } from "../../../runtime/src/instructions/families.ts"
import { parseRequirements } from "../../../runtime/src/instructions/requirements.ts"
import {
  DESIGN_SKILLS,
  embedMateriality,
  OWNED_SKILLS,
  SKILL_ROUTER_MARKER,
  skillRouter,
  SKILL_CATEGORIES,
} from "../../../runtime/src/instructions/skills.ts"
import { HILLCLIMB_REFERENCES } from "../../../runtime/tests/fixtures.ts"
import { build } from "../build.ts"
import packageJson from "../package.json" with { type: "json" }
import {
  BUILTIN_TOOLS,
  CLAUDE_SKILLS,
  CONDITIONAL_SECTIONS,
  DESIGN_SECTION,
  HISTORY_RULES_FILE,
  INSPECTION_SECTION,
  MATERIALITY_FILE,
  MERGE_READY_SECTION,
  NATIVE_WEB_TOOLS,
  ROLE_SECTIONS,
  ROOT_SECTIONS,
  SPECIALIST_SECTIONS,
  WRITER_SECTION,
  WRITING_BAR_SECTION,
} from "../src/agents.ts"
import { DIST_DIRECTORY, ROOT_PLUGIN_DIRECTORY } from "../src/files.ts"
import { DESCRIPTION, generate, GENERATED_PATHS, MARKETPLACE_PATH } from "../src/generate.ts"
import { field, fresh, freshPlugin, PLUGIN, ROOT } from "./built.ts"
import { hostMatches, isExecutable } from "./host.ts"
import "../../../runtime/tests/fixtures.ts"

const read = (...path: Array<string>) => readFileSync(join(ROOT, ...path), "utf8")
const CLAUDE = "packages/runtime/src/instructions/claude-5.5"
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

describe("the generated plugin is in step with its sources", () => {
  test("every committed generated file equals a fresh build, byte for byte", async () => {
    const root = await fresh
    for (const file of generated) {
      expect({ path: file.path, text: read(file.path) }).toEqual({
        path: file.path,
        text: file.content,
      })
      expect({ path: file.path, text: await Bun.file(join(root, file.path)).text() }).toEqual({
        path: file.path,
        text: file.content,
      })
    }
  })

  test("the generated paths hold no file the build does not make", async () => {
    const committed = (await Promise.all(GENERATED_PATHS.map(filesBelow))).flat().toSorted()
    expect(committed).toEqual(generated.map((file) => file.path))
  })

  test("the agent CLI keeps the Codex cloud setup out of its start and loads it from its chunks when a mode needs it", async () => {
    const scripts = join(await freshPlugin, "scripts")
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

  test("a build removes any other file of the plugin", async () => {
    const root = await mkdtemp(join(tmpdir(), "holyagent-keep-"))
    const stale = join(root, ROOT_PLUGIN_DIRECTORY, "scripts", "stale.txt")
    await Bun.write(stale, "old")
    await build(root)
    expect({
      stale: await Bun.file(stale).exists(),
      wrapper: await Bun.file(join(root, ROOT_PLUGIN_DIRECTORY, "scripts", "holyagent")).exists(),
    }).toEqual({ stale: false, wrapper: true })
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

  test("the build is deterministic", async () => {
    const again = await generate()
    expect(again).toEqual(generated)
  })

  test("the wrapper is the one executable", async () => {
    const wrapper = join(PLUGIN, "scripts", "holyagent")
    expect(await isExecutable(wrapper)).toBe(true)
    expect(generated.filter((file) => file.executable).map((file) => file.path)).toEqual([
      "packages/integrations/claude/dist/holyagent/scripts/holyagent",
    ])
  })

  test("the bundled agent CLI keeps the Claude host when a parent supplied the Pi host", async () => {
    const plugin = await freshPlugin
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
      const noted = !file.path.endsWith(".json")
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

  test("the plugin is named and versioned from the package", () => {
    expect(manifest).toMatchObject({
      name: "holyagent",
      version: packageJson.version,
      author: { name: "davidbasilefilho" },
      license: "Apache-2.0",
    })
  })

  test("nothing depends on another plugin, and no generated file names Exa or Billion Context", () => {
    expect(manifest).not.toHaveProperty("dependencies")
    expect(marketplace).not.toHaveProperty("allowCrossMarketplaceDependenciesOn")
    // The bundled scripts carry the runtime, whose Pi code keeps both; the instructions must not.
    for (const file of generated.filter((entry) => !entry.path.endsWith(".js")))
      expect(file.content).not.toMatch(/\bexa\b|(?:web_search|web_fetch)_exa|billion[- ]context/i)
  })

  test("the marketplace points at the root plugin and each category plugin, sibling folders with the same version", () => {
    expect(marketplace).toMatchObject({
      name: "holyagent",
      owner: { name: "davidbasilefilho" },
    })
    const plugins = marketplace["plugins"] as Array<Record<string, unknown>>
    expect(plugins[0]).toEqual({
      name: "holyagent",
      source: "./packages/integrations/claude/dist/holyagent",
      version: packageJson.version,
      description: manifest.description,
    })
    expect(plugins.slice(1).map((plugin) => plugin["name"])).toEqual(
      SKILL_CATEGORIES.map(({ name }) => name),
    )
    for (const plugin of plugins.slice(1))
      expect(plugin).toMatchObject({
        source: `./packages/integrations/claude/dist/${String(plugin["name"])}`,
        version: packageJson.version,
      })
  })

  test("the plugin keeps automatic root selection on hosts that still honor it", () => {
    expect(JSON.parse(read("packages/integrations/claude/dist/holyagent/settings.json"))).toEqual({
      agent: "holyagent",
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

  test("are exactly the session, rules, workflow, model-guard, launch, cloud-child and stop-reminder hooks, in exec form that runs bun on the bundle, with no shell", () => {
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
        { matcher: "Agent", hooks: [command("model-guard")] },
        {
          matcher:
            "^(?!(?:Read|Grep|Glob|LSP|ToolSearch|WebFetch|WebSearch|TodoWrite|TaskCreate|TaskGet|TaskList|TaskUpdate)$)",
          hooks: [command("root-rules", {}, "cloud-gate.js")],
        },
      ],
      PostModelSwitch: [{ hooks: [command("model-guard")] }],
      PostToolUse: [
        { matcher: "Agent", hooks: [command("agent-launch")] },
        { matcher: CHILD_TOOL_MATCHER, hooks: [command("cloud-child")] },
      ],
      Stop: [{ hooks: [command("stop-reminder")] }],
    })
  })

  test("the model guard runs before the Agent tool and after a model switch, and adds nothing to the context at start", () => {
    const guard = [...(hooks.PreToolUse ?? []), ...(hooks.PostModelSwitch ?? [])].filter((group) =>
      group.hooks.some((hook) => (hook.args as Array<string>).at(-1) === "model-guard"),
    )
    expect(guard.map((group) => group.matcher)).toEqual(["Agent", undefined])
    // A failure of the guard lets the launch through; it is not one of the hooks that block.
    for (const hook of guard.flatMap((group) => group.hooks))
      expect(hook).not.toHaveProperty("onFailure")
    // The model is recorded by the session hook, so no second process starts at the session's start.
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

  test("no hook is a Bash guard or a version-control reminder: the rules are instruction text", () => {
    expect(JSON.stringify(hooks)).not.toContain("redirect")
    expect(JSON.stringify(hooks)).not.toContain("vcs-reminder")
    expect(JSON.stringify(hooks)).not.toContain('"Bash"')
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

  test("the model can load it, with a short description limited to an incomplete-setup report or a review or undo request", () => {
    expect(field(text, "disable-model-invocation")).toBeUndefined()
    const description = field(text, "description") ?? ""
    // The description joins every session's context, so it stays one short sentence.
    expect(description.length).toBeLessThanOrEqual(160)
    expect(description).toContain("SessionStart reports HolyAgent setup incomplete")
    expect(description).toMatch(/review or undo/)
  })

  test("it repairs an incomplete setup without a dry run or confirmation, never asks about the git instructions, reports briefly and returns to the task", () => {
    expect(text).toContain("no `--dry-run`, preview or confirmation")
    expect(text).toContain("Do not ask about Claude Code's built-in git instructions")
    expect(text).not.toContain("Drop Claude Code's built-in git instructions?")
    expect(text).not.toContain("`Apply (recommended)` first")
    expect(text).toContain("--git-instructions apply")
    expect(text).toContain("report in one or two lines what changed")
    expect(text).toContain("go back to the user's task")
  })

  test("its argument hint still accepts the git answer and none of the removed opt-in flags", () => {
    const hint = field(text, "argument-hint") ?? ""
    expect(hint).toContain("--git-instructions apply|keep")
    for (const removed of ["--deny-native-web", "--omit-git-instructions", "--opus-high-effort"])
      expect(text).not.toContain(removed)
  })

  test("it pre-authorizes only the setup invocation of the plugin's own CLI", () => {
    const allowed = field(text, "allowed-tools") ?? ""
    expect(allowed).toMatch(/^Bash\(bun [^)]*holyagent\.js\*? setup\*\)$/)
    expect(allowed).not.toContain(",")
  })

  test("the cloud route names the command of this build's version, not a placeholder or latest", () => {
    expect(text).toContain(`\`${CLOUD_SETUP_COMMAND}\``)
    expect(text).not.toContain("{{")
    expect(text).not.toContain("@latest")
    expect(CLOUD_SETUP_COMMAND).toContain(`holyagent@${packageJson.version}`)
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
  test("have one agent for each route plus the root, named in kebab case like the route", () => {
    const names = generated
      .filter((file) => file.path.includes("/agents/"))
      .map((file) => file.path.split("/").at(-1)?.replace(/\.md$/, "") ?? "")
      .toSorted()
    expect(names).toEqual(["holyagent", ...ROUTES.map((route) => route.agent)].toSorted())
    for (const route of ROUTES)
      expect(field(agent(route.agent)?.content ?? "", "name")).toBe(route.agent)
    expect(field(agent("holyagent")?.content ?? "", "name")).toBe("holyagent")
  })

  test("no agent name or reference has a dot or an uppercase letter, and each is a route's agent", () => {
    const agents = new Set(ROUTES.map((route) => route.agent))
    const references = generated
      .filter((file) => !file.path.includes("/scripts/"))
      .flatMap((file) => file.content.match(/holyagent:[A-Za-z0-9._-]+/g) ?? [])
      .map((reference) => reference.slice("holyagent:".length))
    const known = new Set([...agents, ...SKILLS])
    for (const name of [...references, ...ROUTES.map((route) => route.agent)]) {
      expect(name).toMatch(/^[a-z]+(?:-[a-z]+)*$/)
      expect(known.has(name)).toBe(true)
    }
    for (const file of generated.filter((f) => f.path.includes("/agents/")))
      expect(frontmatter(file.content)).not.toMatch(/Worker\.|Reviewer\.|Explorer\.|Librarian\./)
  })

  test("the root's body is the files of root/ in the fixed order", () => {
    // The history rules continue the bullet list before them; every other section is a paragraph.
    const body = ROOT_SECTIONS.map(
      (name, at) =>
        `${at === 0 ? "" : name === HISTORY_RULES_FILE ? "\n" : "\n\n"}${read(
          `${CLAUDE}/root`,
          name,
        )
          .trim()
          .replace(SKILL_ROUTER_MARKER, skillRouter("root", CLAUDE_SKILLS))}`,
    ).join("")
    expect(agent("holyagent")?.content.endsWith(`\n---\n\n${body}\n`)).toBe(true)
    expect(ROOT_SECTIONS.slice(0, ROOT_CORE_FILES.length)).toEqual([...ROOT_CORE_FILES])
  })

  test("the root agent holds each of the user's behavior rules once", () => {
    const content = agent("holyagent")?.content ?? ""
    for (const rule of [
      "Acknowledge a user message that arrives mid-turn with one short line",
      "mention, suggestion or capability question is not approval",
      "Put every question (clarification, confirmation, choice, missing fact, offer) through AskUserQuestion",
      "Never work around an unresolved denial through another tool, script or link",
      "After an explicit user denial, stop that line of work",
      "that line is not the answer",
      "update_plan",
    ])
      expect({ rule, count: content.split(rule).length - 1 }).toEqual({ rule, count: 1 })
  })

  test("the root text states the rules that two sections once shared in one section only", () => {
    const content = agent("holyagent")?.content ?? ""
    for (const rule of [
      "Delegate when the work splits into independent pieces",
      "Keep the brief out of context",
      "Do not poll or send status nudges",
      "Never force-push",
      "a harness demand for visible output after an empty reply",
      "recheck the affected evidence on the final head before pushing",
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
    expect(read(`${CLAUDE}/root`, "version-control.md")).not.toContain("platform assigns")
  })

  test("the precedence has one source file that the root core and the specialist text embed, and every prompt carries it once", () => {
    const source = read(CLAUDE, PRECEDENCE_FILE.replace("../", "")).trim()
    expect(source).toContain("1. mergeability in the target repository")
    expect(source).toContain("2. project patterns;")
    expect(source).toContain("3. HolyAgent defaults.")
    expect(source).toContain("does not waive a rule that needs the user's approval")
    expect(ROOT_CORE_FILES).toContain(PRECEDENCE_FILE)
    expect(ROOT_CORE).toContain(source)
    expect(SPECIALIST_SECTIONS).toContain(PRECEDENCE_FILE)
    for (const route of [undefined, ...ROUTES]) {
      const text = agent(route?.agent ?? "holyagent")?.content ?? ""
      expect({ agent: route?.agent, copies: text.split(source).length - 1 }).toEqual({
        agent: route?.agent,
        copies: 1,
      })
    }
    // No other source states the order, so there is nothing to keep in step with the shared file.
    for (const folder of ["root", "specialist"])
      for (const name of readdirSync(join(ROOT, CLAUDE, folder)))
        expect({
          name,
          states: read(CLAUDE, folder, name).includes("1. mergeability in the target repository"),
        }).toEqual({
          name,
          states: false,
        })
  })

  test("the code quality rules reach the writers and the reviewers of code and artifacts, and no other role", () => {
    const holding = ROUTES.filter((route) =>
      agent(route.agent)?.content.includes("## Code quality"),
    ).map((route) => route.agent)
    expect(holding.toSorted()).toEqual(
      [
        "worker-mechanical",
        "worker-implementation",
        "worker-integration",
        "worker-debugging",
        "worker-visual",
        "reviewer-code",
        "reviewer-testing",
        "reviewer-artifact",
      ].toSorted(),
    )
    const rules = read(`${CLAUDE}/specialist`, "code-quality.md")
    for (const part of [
      "Reuse existing code and instructions",
      "the occurrences enforce the same invariant and sharing makes the result simpler",
      "repeated I/O, quadratic loops over data that grows, unbounded memory, blocking calls on hot paths and redundant process spawns",
      "Skip micro-optimization that costs readability without a measured or obvious gain",
      "comments that explain why, not what",
      "Report duplication outside them as a note",
      "A reviewer reports duplication of logic or instructions that the change introduces, and a performance problem with its evidence",
      "a finding blocks only when the change also makes existing behavior or performance worse, fails a gate, breaks a stated repository rule or leaves a duplicate that already disagrees with its original",
      "otherwise it is optional, as is anything already on the base",
    ])
      expect({ part, found: rules.includes(part) }).toEqual({ part, found: true })
  })

  test("the code quality text owns the severity of duplication and performance findings, and the other texts do not restate it", () => {
    const sources = {
      mergeReady: read(CLAUDE, "specialist", "merge-ready.md"),
      assignments: read(CLAUDE, "root", "assignments.md"),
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
    expect(sources.mergeReady).toContain("which set their own severity")
    expect(sources.assignments).toContain(
      "carry the severity the specialists' code quality rules give them",
    )
    for (const route of ROUTES) {
      const text = agent(route.agent)?.content ?? ""
      if (text.includes("## Code quality"))
        expect({
          agent: route.agent,
          copies: text.split("a finding blocks only when").length - 1,
        }).toEqual({
          agent: route.agent,
          copies: 1,
        })
    }
  })

  test("the root text says what to do with an Assignment that assignment reports does not list", () => {
    const text = read(`${CLAUDE}/root`, "workflows.md")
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
      "branches are the user's to remove: they keep history and references after a merge, and deleting is destructive",
      "delete a branch, local or remote, merged or not, only when the user asks",
      "do not pass `--delete-branch` (or the api equivalent) when merging",
      "leave a repository's own auto-delete-on-merge setting as it is",
      "do not propose deleting them",
      "offer deletion as an askuserquestion option",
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
    const content = (agent("holyagent")?.content ?? "").replace(/\s+/g, " ")
    for (const part of [
      "Call a PR merge-ready once its current head passes the applicable gates and the reviews that the work’s risk, the user or repository policy call for are done",
      "Merge only within authorization already given or newly granted",
      "Recheck head, approvals, checks and protections before merging",
      "Otherwise leave it unmerged and report what is missing",
      "Choose the repository method first",
      "retarget the next PR to the base, since its commits are no longer in the base's history: if the base's tree equals the merged PR's head tree, reconcile the next branch with `git merge -s ours <base>`",
      "a PR waiting for authorization or a readiness condition with its exact reason",
    ])
      expect({ part, found: content.includes(part) }).toEqual({ part, found: true })
    const babysit = ownedSkill("babysit")?.content
    expect(babysit).toContain(
      "once the current head and all applicable reviews and gates are ready",
    )
    expect(babysit).not.toContain("merging still needs the user's approval")
    const requirements = REQUIREMENTS
    for (const id of ["R-NOASK", "R-MERGEWAIT"])
      expect({ id, found: requirements.includes(`- ${id}:`) }).toEqual({ id, found: true })
  })

  test("the root asks only a question that passes one general test, with the common unnecessary questions as illustrations and the rules that say when to ask agreeing", () => {
    const content = (agent("holyagent")?.content ?? "").replace(/\s+/g, " ")
    for (const part of [
      "A question is unnecessary when its answer would not change what you do, or when something already settles it",
      "the target repository's conventions",
      "a default that holyagent's rules or the repository define",
      "a fact a specialist can establish",
      "Ask only a question that passes this test",
      "These common questions fail the test",
      "whether or how to merge (follow the authorization and readiness rules in Version control",
      "whether to delete branches",
      "confirmation of a plan the user did not ask for",
      "whether to continue or to wait",
      "through AskUserQuestion, recommended option first",
      "only if the host has none, ask one concise question in the final message",
    ])
      expect({ part, found: content.includes(part) }).toEqual({ part, found: true })
    expect(content).not.toContain("Ask only when the answer materially changes the result")
    const requirement = REQUIREMENTS
    expect(requirement).toContain("- R-NOASK:")
  })

  test("every specialist, reviewers included, is told never to change HEAD, a branch, the index or the working tree of a shared checkout", () => {
    const rule =
      "Never change HEAD, a branch, the index or the working tree of a checkout other workers share with git commands (`switch`, `restore`, `clean`, `add`, `rebase`, `cherry-pick`)"
    const alternatives =
      "`git show <sha>:<path>`, `git diff`, or `git archive <sha>` extracted into the scratchpad"
    for (const route of ROUTES) {
      const text = agent(route.agent)?.content ?? ""
      expect({ agent: route.agent, rule: text.includes(rule) }).toEqual({
        agent: route.agent,
        rule: true,
      })
      expect({ agent: route.agent, alternatives: text.includes(alternatives) }).toEqual({
        agent: route.agent,
        alternatives: true,
      })
    }
    expect(agent("reviewer-code")?.content).toContain("never `git checkout`")
    expect(agent("reviewer-testing")?.content).toContain(
      "never `git checkout` in the shared checkout",
    )
    expect(agent("holyagent")?.content).not.toContain(rule)
  })

  test("the static root text holds no cloud identity guidance: the session-start hook adds it in a cloud session", () => {
    const content = agent("holyagent")?.content ?? ""
    for (const part of ["get_me", "vcs identity", "users.noreply.github.com"])
      expect({ part, found: content.includes(part) }).toEqual({ part, found: false })
    expect(content).toContain("commits use the configured git identity")
  })

  test("the session reminder states each rule once and none that the core root rules hold", () => {
    const reminder = read(CLAUDE, "session-reminder.md")
    for (const rule of [
      "Keep Intent and Assignment records current",
      "mid-turn",
      "Mention is not authorization",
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
    const coverage = REQUIREMENT_COVERAGE["claude-5.5"]
    expect(ids.toSorted()).toEqual(Object.keys(coverage).toSorted())

    const assembled = [
      ...SKILLS.map((name) => `skills/${name}/SKILL.md`),
      ...HILLCLIMB_REFERENCES.map((reference) => `skills/hillclimb/references/${reference}.md`),
      ...ROOT_SECTIONS.map((name) => toPosix(normalize(`root/${name}`))),
      ...SPECIALIST_SECTIONS.map((name) => toPosix(normalize(`specialist/${name}`))),
      ...CONDITIONAL_SECTIONS.map(({ file }) => `specialist/${file}`),
      "shared/materiality.md",
      "design-core/core.md",
      ...Object.entries(ROLE_SECTIONS).flatMap(([role, names]) =>
        names.map((name) => `${roleFolder(role)}/${name}`),
      ),
    ]
    for (const [id, entry] of Object.entries(coverage)) {
      // A requirement that code or documentation carries has no section to reach agents; the
      // runtime tests check that file.
      if ("carriedBy" in entry) continue
      const { section, phrase } = entry
      expect({ id, assembled: assembled.includes(section) }).toEqual({ id, assembled: true })
      expect({ id, holds: read(CLAUDE, section).includes(phrase) }).toEqual({ id, holds: true })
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
          ? ROUTES.filter((route) => inspection?.applies(route)).map((route) => route.agent)
          : section.startsWith("shared/")
            ? ["holyagent", ...ROUTES.map((route) => route.agent)]
            : section.startsWith("roles/")
              ? [section.split("/").slice(1, 3).join("-")]
              : ROUTES.filter((route) => conditional?.applies(route) ?? true).map(
                  (route) => route.agent,
                )
      for (const name of reached)
        expect({ id, name, reaches: agent(name)?.content.includes(phrase) }).toEqual({
          id,
          name,
          reaches: true,
        })
    }
  })

  test("every file of root/, specialist/ and roles/ is assembled and every assembled file exists", () => {
    const assembled = (folder: string, names: ReadonlyArray<string>) => {
      expect({ folder, files: readdirSync(join(ROOT, CLAUDE, folder)).toSorted() }).toEqual({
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
        listed: readdirSync(join(ROOT, CLAUDE, "shared")).includes(name.replace("../shared/", "")),
      }).toEqual({ name, listed: true })
    expect(Object.keys(ROLE_SECTIONS).toSorted()).toEqual(ROUTES.map((r) => r.agent).toSorted())
    for (const [role, names] of Object.entries(ROLE_SECTIONS)) {
      assembled(roleFolder(role), names)
      expect(names[0]).toBe("purpose.md")
    }
  })

  test("a specialist is its role sections, then the conduct sections, in the fixed order", () => {
    for (const route of ROUTES) {
      const text = agent(route.agent)?.content ?? ""
      const parts = [
        ...(ROLE_SECTIONS[route.agent] ?? []).map((name) =>
          read(`${CLAUDE}/${roleFolder(route.agent)}`, name).trim(),
        ),
        ...SPECIALIST_SECTIONS.map((name) => read(`${CLAUDE}/specialist`, name).trim()),
      ]
      const at = parts.map((part) => text.indexOf(part))
      expect(at.every((position) => position >= 0)).toBe(true)
      expect(at).toEqual(at.toSorted((a, b) => a - b))
    }
  })

  test("the root carries the instruction guidelines and the integration-base and task list defaults", () => {
    const text = agent("holyagent")?.content ?? ""
    expect(text).toContain(read(`${CLAUDE}/root`, "instruction-guidelines.md").trim())
    expect(text).toContain("open one ordinary PR back to that base")
    expect(text).toContain("Stack PRs only when the project or user explicitly requires it.")
    expect(text).toContain(
      "Keep a task list (TaskCreate/TaskUpdate or update_plan, loaded first if deferred)",
    )
  })

  test("the language rule is stated by the root and the specialists, and nothing contradicts it", () => {
    const root = agent("holyagent")?.content ?? ""
    expect(root).toContain("in English by default unless the target repository's convention")
    expect(root).toContain("in the language of the user's latest message")
    for (const route of ROUTES)
      expect(agent(route.agent)?.content).toContain(
        "in English unless the repository's convention says otherwise",
      )
    for (const file of generated.filter((f) => f.path.includes("/agents/")))
      expect(file.content).not.toMatch(
        /user's language|repository's language|in the user's most recent language/,
      )
  })

  test("specialists run in the background with a warm cache and the route's model and effort", () => {
    for (const route of ROUTES) {
      const text = agent(route.agent)?.content ?? ""
      expect(field(text, "model")).toBe(route.model)
      expect(field(text, "effort")).toBe(route.effort)
      expect(field(text, "background")).toBe("true")
      expect(frontmatter(text)).toContain("experimental:\n  cacheTtl: 1h")
      expect(text).toContain(
        `You are the holyagent ${route.agent} specialist. Independence: ${route.independence}.`,
      )
      for (const name of SPECIALIST_SECTIONS)
        expect(text).toContain(read(`${CLAUDE}/specialist`, name).trim())
    }
  })

  test("only the reviewers list their tools, so they inherit no MCP tool schemas; every other agent denies built-ins and inherits MCP tools; only the librarians keep the native web tools", () => {
    const searching = ROUTES.filter((route) => route.capabilities.includes("Search")).map(
      (route) => `agents/${route.agent}.md`,
    )
    expect(searching.toSorted()).toEqual([
      "agents/librarian-lookup.md",
      "agents/librarian-research.md",
    ])
    for (const file of generated.filter((f) => f.path.includes("/agents/"))) {
      const head = frontmatter(file.content)
      expect(head).not.toMatch(/Agent\(/)
      const reviewer = /\/agents\/reviewer-/.test(file.path)
      // A reviewer states an allowlist and no denylist; every other agent the reverse.
      expect(/^tools:/m.test(head)).toBe(reviewer)
      expect(/^disallowedTools:/m.test(head)).toBe(!reviewer)
      const denied = deniedTools(file.path)
      const keeps = searching.some((path) => file.path.endsWith(path))
      for (const web of NATIVE_WEB_TOOLS) expect(withholds(file.path, web)).toBe(!keeps)
      expect(denied.some((tool) => tool.startsWith("mcp__"))).toBe(false)
      for (const tool of denied) expect(BUILTIN_TOOLS).toContain(tool)
    }
  })

  test("a reviewer's allowlist names its built-ins and no more: Bash for reading everywhere but the visual reviewer, which adds the MCP servers it inspects through", () => {
    const reading = ["Read", "Grep", "Glob"]
    const shell = ["Read", "Bash", "Monitor", "Grep", "Glob"]
    const expected: Record<string, ReadonlyArray<string>> = {
      "reviewer-artifact": [...shell, "Skill"],
      "reviewer-audit": shell,
      "reviewer-code": [...shell, "Skill"],
      "reviewer-security": [...shell, "Skill"],
      "reviewer-testing": shell,
      "reviewer-visual": [
        ...reading,
        "Skill",
        "ToolSearch",
        "mcp__t3-code__*",
        "mcp__computer-use__*",
        "mcp__claude-in-chrome__*",
        "mcp__Claude_Browser__*",
      ],
    }
    expect(Object.keys(expected).toSorted()).toEqual(
      ROUTES.filter((route) => route.role === "Reviewer")
        .map((route) => route.agent)
        .toSorted(),
    )
    for (const [name, tools] of Object.entries(expected))
      expect({ name, tools: allowedTools(`agents/${name}.md`).toSorted() }).toEqual({
        name,
        tools: tools.toSorted(),
      })
  })

  test("the reviewers audit a whole codebase from an explicit range, report every finding without a length limit, and Reviewer.code checks library claims with a script", () => {
    for (const name of ["reviewer-code", "reviewer-security"])
      expect(agent(name)?.content).toContain("A whole-codebase review names an explicit range")
    expect(agent("reviewer-audit")?.content).toContain(
      "A whole-codebase audit names an explicit range",
    )
    for (const name of ["reviewer-code", "reviewer-security", "reviewer-audit"])
      expect(agent(name)?.content).toContain("git hash-object -t tree /dev/null")
    expect(agent("reviewer-code")?.content).toContain("throwaway script under `/tmp`")
    for (const route of ROUTES.filter((route) => route.role === "Reviewer"))
      expect(agent(route.agent)?.content).toContain(
        "every finding with its file and line, the concrete failure scenario and the fix, then what it checked and found fine, with no limit on its length",
      )
  })

  test("the root briefs a review with diff file and range, reads long files by sections and sends long logs to a file", () => {
    const root = agent("holyagent")?.content ?? ""
    // The brief the CLI writes names the work tree, so the root adds only the diff file and range.
    expect(root).toContain(
      "names the path of the diff file a writer lists as `diff-file` evidence and the range under review",
    )
    expect(root).toContain("by sections with an offset and a limit")
    expect(root).toContain("to a file and read a summary of it")
  })

  test("the security reviewer can search without Grep and Glob: it has Bash and is told to use it for reading", () => {
    const tools = allowedTools("agents/reviewer-security.md")
    expect(tools).toContain("Bash")
    expect(tools).toContain("Monitor")
    expect(agent("reviewer-security")?.content).toContain(
      "A reviewer's Bash is for reading: git read commands, search, and checks that write only build output, caches and `/tmp`. On a host without Grep and Glob it is the way to search.",
    )
    // Without the route, a host that builds Grep and Glob out would leave only Read.
    expect(allowedTools("agents/reviewer-visual.md")).not.toContain("Bash")
  })

  test("each role and the root keep exactly their built-in tools, Grep and Glob included", () => {
    // Search uses what the platform provides: the host's Grep and Glob, and the machine's own tools through Bash.
    const reading = ["Read", "Grep", "Glob"]
    const writing = ["Read", "Write", "Edit", "Bash", "Monitor", "Grep", "Glob"]
    const shell = ["Read", "Bash", "Monitor", "Grep", "Glob"]
    // The Skill tool loads the owned skills natively, so each role an owned skill is routed to has it.
    const previous: Record<string, ReadonlyArray<string>> = {
      holyagent: [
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
      ],
      "explorer-map": reading,
      "explorer-lookup": reading,
      "explorer-trace": reading,
      "librarian-lookup": [...reading, ...NATIVE_WEB_TOOLS],
      "librarian-research": [...reading, ...NATIVE_WEB_TOOLS],
      "worker-operations": [...shell, "Skill"],
      "worker-validation": [...shell, "Skill"],
      "worker-mechanical": writing,
      "worker-implementation": [...writing, "Skill"],
      "worker-integration": [...writing, "Skill"],
      "worker-debugging": [...writing, "Skill"],
      "worker-visual": [...writing, "Skill"],
    }
    expect(Object.keys(previous).toSorted()).toEqual(
      [
        "holyagent",
        ...ROUTES.filter((route) => route.role !== "Reviewer").map((route) => route.agent),
      ].toSorted(),
    )
    for (const [name, builtins] of Object.entries(previous)) {
      // The reviewers list their tools instead; their own test asserts the allowlists.
      const effective = BUILTIN_TOOLS.filter(
        (tool) => !deniedTools(`agents/${name}.md`).includes(tool),
      )
      // ToolSearch loads deferred MCP tools, so every agent keeps it besides its previous built-ins.
      expect({ name, effective: effective.toSorted() }).toEqual({
        name,
        effective: [...builtins, "ToolSearch"].toSorted(),
      })
    }
    // The documented built-ins a background subagent keeps, and the root's extras, are all covered.
    for (const tool of ["Write", "Edit", "NotebookEdit", "Bash", "WebSearch", "WebFetch", "Agent"])
      expect(BUILTIN_TOOLS).toContain(tool)
  })

  test("the root runs on opus, and the librarians are told to search with the native web tools", () => {
    expect(field(agent("holyagent")?.content ?? "", "model")).toBe("opus")
    for (const name of ["librarian-lookup", "librarian-research"]) {
      const text = agent(name)?.content ?? ""
      expect(text).toContain("`WebSearch`")
      expect(text).toContain("`WebFetch`")
    }
  })

  test("the root declares high effort, which the specialists' route-set efforts do not follow", () => {
    expect(field(agent("holyagent")?.content ?? "", "effort")).toBe("high")
    for (const route of ROUTES)
      expect(field(agent(route.agent)?.content ?? "", "effort")).toBe(route.effort)
  })

  test("the root can act directly, avoids polling and uses the specialist routes when needed", () => {
    const text = agent("holyagent")?.content ?? ""
    for (const part of [
      "Delegate when the work splits into independent pieces",
      "Keep the brief out of context",
      "`assignment close <id> --outcome <o> --report-file <path>`",
      "Start a single specialist with Agent",
      "paths for authorized direct edits or accepted Assignments",
      "Use an independent reviewer when task complexity, material risk, the user or repository policy warrants it",
      "Address optional changes only when materially useful and within scope",
      "A validated vulnerability introduced or worsened",
      "Do not poll or send status nudges",
      "A wake that changes nothing needs only a status",
      "are a measured recommendation, not a rule",
      "data, list or count corrections",
      "resolving conflicts in tests or generated files",
      "Worker.validation for gate runs",
      "builds and screenshot capture",
      "`holyagent-cli assignment reports <journal.jsonl>`",
      "`{ done: [ids] }`",
    ])
      expect({ part, found: text.includes(part) }).toEqual({ part, found: true })
    expect(text).not.toMatch(
      /Run no gates|one-entry workflow|one more repair round|cap on the report|read the image in the main thread|leave implementation to specialists|never implement/i,
    )
    expect(text).not.toContain("Read screenshots yourself")
  })

  test("the root never works on a platform-assigned branch, asks when the conventional push is refused, and commits atomically with squash merge by default", () => {
    const text = agent("holyagent")?.content ?? ""
    for (const part of [
      "Never work on a branch the platform assigns",
      "Before the first commit, check `git branch --show-current`",
      "first create the conventional branch",
      "commit and push only there",
      "If the push is refused, stop, report and ask through AskUserQuestion whether to push to the assigned branch",
      "a branch the user named as the work branch is not one",
      "it is never a default, so park the push when the user is away",
      "a decision the rules reserve for the user's answer (pushing to the platform-assigned branch, approvals) is parked, never defaulted",
      "never work around a refused push",
      "`exp/<experiment>/<type>/<change>` for work with no published version",
      "`release/<version>/<type>/<change>` when the repository has tags or releases",
      "each commit on a branch is atomic",
      "a Conventional Commit",
      "PRs merge by squash by default, with the PR title as the Conventional summary",
      "Branch protection, merge settings and conventions decide first (Precedence)",
      "After a lower PR squash-merges, retarget the next PR to the base",
    ])
      expect({ part, found: text.includes(part) }).toEqual({ part, found: true })
    for (const part of [
      "use it as the work branch",
      "may have pushed",
      "cloud sessions may push only",
      "When the platform assigns a branch",
      "whether to open the PR from a branch that follows it",
    ])
      expect({ part, found: text.includes(part) }).toEqual({ part, found: false })
    expect(text).not.toContain("when the version workflow fits")
  })

  test("the removed skills are gone from the plugin, and the roles start with the built-in reviews", () => {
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
    expect(agent("reviewer-code")?.content).toContain(
      "Start every review, re-reviews included, with the built-in `/code-review`",
    )
    expect(agent("reviewer-security")?.content).toContain("built-in `/security-review`")
    for (const text of generated.map((file) => file.content))
      expect(text).not.toMatch(/`assignments` skill|grill-me|stacks-and-ci|continue-work/)
  })

  test("the root reads the base, the PR target and every non-work branch from the repository's conventions, hardcoding none", () => {
    const text = (agent("holyagent")?.content ?? "").replace(/\s+/g, " ")
    for (const part of [
      "The base is the branch the conventions or the user name as the work's target, else the default branch",
      "supply only the remote and the default branch, so the base (see the identity rules) comes from the conventions or the user first",
      "start the work branch from the intended integration base",
      "check the intended PR target against the repository’s branch rules",
      "If a requested stack target is barred, use the permitted integration base instead",
      "which also decides any other branch the plan needs (an integration branch, where it is cut from and who cuts it)",
      "cut from the start the convention gives, carrying only that start, and pushed as part of this plan without asking (Precedence)",
      "Pushing commits onto an existing base needs the user's approval",
      "Creating and pushing a convention-named base absent remotely is not such a push; pushing commits to an existing base is",
      "`git diff <target>...HEAD` (the PR's actual target: the integration base, or its named predecessor in a required stack)",
    ])
      expect({ part, found: text.includes(part) }).toEqual({ part, found: true })
    expect(text).not.toContain("git diff <base>...HEAD")
    // One definition of the base, in the identity rules that the session-start core carries.
    expect(text.split("as the work's target, else the default branch").length - 1).toBe(1)
    expect(read(CLAUDE, "roles/reviewer/code/range.md")).not.toContain("<base>")
    expect(read(CLAUDE, "roles/reviewer/code/builtin-review.md")).not.toContain("<base>")
    expect(text).not.toMatch(/release\/\d|integration branch cut from main/)
  })

  test("no specialist preloads a skill: what a role always needs is fixed text in it", () => {
    for (const route of ROUTES)
      expect(frontmatter(agent(route.agent)?.content ?? "")).not.toContain("skills:")
  })

  test("the mergeability bar and the inspection rules are fixed text in exactly the roles that need them, once", () => {
    for (const { file, applies } of CONDITIONAL_SECTIONS) {
      const section = Effect.runSync(
        embedMateriality(read(`${CLAUDE}/specialist`, file), read(MATERIALITY_FILE), file),
      ).trim()
      for (const route of ROUTES) {
        const text = agent(route.agent)?.content ?? ""
        expect({ file, agent: route.agent, copies: text.split(section).length - 1 }).toEqual({
          file,
          agent: route.agent,
          copies: applies(route) ? 1 : 0,
        })
      }
    }
    const merge = ROUTES.filter((route) =>
      agent(route.agent)?.content.includes("A change is merge-ready when"),
    ).map((route) => route.agent)
    expect(merge.toSorted()).toEqual(
      [
        "worker-mechanical",
        "worker-implementation",
        "worker-integration",
        "worker-debugging",
        "worker-visual",
        "reviewer-code",
        "reviewer-testing",
      ].toSorted(),
    )
    expect(MERGE_READY_SECTION).toBe("merge-ready.md")
    const inspection = Effect.runSync(
      embedMateriality(
        read(`${CLAUDE}/specialist`, INSPECTION_SECTION),
        read(MATERIALITY_FILE),
        INSPECTION_SECTION,
      ),
    ).trim()
    const inspecting = ROUTES.filter((route) =>
      agent(route.agent)?.content.includes(inspection),
    ).map((route) => route.agent)
    expect(inspecting.toSorted()).toEqual(["reviewer-visual", "worker-visual"])
  })

  test("each visual role says once that a missing target record blocks the inspection and that it starts no target", () => {
    for (const name of ["worker-visual", "reviewer-visual"]) {
      const text = agent(name)?.content ?? ""
      expect({ name, copies: text.match(/no record (?:is )?named/g)?.length }).toEqual({
        name,
        copies: 1,
      })
      expect({ name, copies: text.match(/start none of your own/gi)?.length }).toEqual({
        name,
        copies: 1,
      })
    }
  })

  test("the visual roles send the design guidance to the platform skill their criteria name, and no other agent does", () => {
    for (const route of ROUTES) {
      const text = agent(route.agent)?.content ?? ""
      const visual = ["worker-visual", "reviewer-visual"].includes(route.agent)
      expect({ agent: route.agent, section: text.includes("## Design guidance") }).toEqual({
        agent: route.agent,
        section: visual,
      })
      if (visual) {
        const section = read(`${CLAUDE}/${roleFolder(route.agent)}`, DESIGN_SECTION).trim()
        expect(text).toContain(section)
        expect(section).toContain("the platform design skill whose file your criteria name")
        expect(section).toContain("checklist")
        expect(section).not.toMatch(/frontend.design/i)
      }
    }
  })

  test("the platform design skills carry the design directives that the visual roles no longer embed", () => {
    const core = [
      "ask the user through the host's question tool before planning when you have it",
      "Let the subject supply the look",
      "accept visual risk when it earns its place",
      "settle the palette (a small named set, each color with a role)",
      "A local change to an existing design needs no plan",
      "Keep expressive elements that already serve the brief",
      "remove decoration when it competes with the user’s task",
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
    for (const route of ROUTES) {
      const prompt = agent(route.agent)?.content ?? ""
      expect(prompt.includes(directive)).toBe(
        OWNED_SKILLS.some((entry) => entry.roles.includes(route.roleTask)),
      )
    }
    expect(agent("holyagent")?.content).not.toContain(directive)
  })

  test("each agent description stands alone, without pointing at text below it", () => {
    for (const route of ROUTES)
      expect({
        agent: route.agent,
        points: /\b(below|above)\b/.test(
          field(agent(route.agent)?.content ?? "", "description") ?? "",
        ),
      }).toEqual({ agent: route.agent, points: false })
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
      "Reviewer.visual has no shell",
      "Only the owner stops a target",
      "- Web:",
      "- Terminal UI:",
      "- Linux desktop:",
      "- Android:",
      "- iOS:",
      "- macOS and Windows desktop:",
      "interchangeable example",
      "[verify]",
      "reports it blocked with the reason and what would unblock it",
      "a web build of a native app is not the native render",
    ])
      expect({ part, found: skill?.includes(part) }).toEqual({ part, found: true })
    expect(read("packages/integrations/claude/dist/holyagent/skills/dev-server/SKILL.md")).toBe(
      skill ?? "",
    )
    const roleParts: Record<string, ReadonlyArray<string>> = {
      "worker-operations": [
        "the target record",
        "report it blocked with the reason and what would unblock it",
      ],
      "worker-visual": [
        "the target record in your criteria, never from a bare URL",
        "with no record named or the target down",
      ],
      "reviewer-visual": [
        "the target record in your criteria",
        "with no record named or the target down",
      ],
    }
    for (const [name, parts] of Object.entries(roleParts))
      for (const part of parts)
        expect({ name, part, found: agent(name)?.content.includes(part) }).toEqual({
          name,
          part,
          found: true,
        })
  })

  test("the root arbitrates specialist evidence without sending the arbitration body to specialists", () => {
    const root = agent("holyagent")?.content ?? ""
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
    for (const route of ROUTES) {
      const prompt = agent(route.agent)?.content ?? ""
      expect(prompt).not.toContain("## Evidence arbitration")
    }
    expect(generated.some(({ path }) => path.endsWith("/evidence-judging/SKILL.md"))).toBe(false)
  })

  test("root visual guidance gates the first visual dispatch and requires acceptance of final captures", () => {
    const root = agent("holyagent")?.content ?? ""
    // The root names visual work and loads `dev-server`, which holds the rules.
    expect(root).toContain("load the HolyAgent `dev-server` skill and the platform design skill")
    const visual = ownedSkill("dev-server")?.content ?? ""
    for (const part of [
      "complete and accept baseline collection before dispatching any task source-writing Assignment",
      "Your final pass decides visual acceptance",
      "A report alone cannot establish a visual pass",
      "If captures are missing or unviewable, request them",
      "`web-design`, `mobile-design`, `desktop-design` or `tui-design`",
      "judge the changed final captures",
    ])
      expect({ part, found: visual.includes(part) }).toEqual({ part, found: true })
    expect(generated.some(({ path }) => path.endsWith("/visual-judging/SKILL.md"))).toBe(false)
    // The platform skill reaches both specialists by a literal path: the dispatch rules (the root
    // body and the session-start core alike) say a brief names a plugin file by its absolute path
    // and where the plugin folder is read from; the skill points to them and does not repeat why.
    for (const text of [root, ROOT_CORE])
      for (const part of [
        "Name plugin files by literal absolute path",
        "the directory above `scripts/`",
      ])
        expect({ part, found: text.includes(part) }).toEqual({ part, found: true })
    for (const name of ["worker-visual", "reviewer-visual"]) {
      const text = agent(name)?.content ?? ""
      expect({ name, found: text.includes("read that file") }).toEqual({ name, found: true })
    }
    expect(agent("reviewer-visual")?.content).toContain(
      "List the paths of the final captures you judged from",
    )
    expect(agent("reviewer-visual")?.content).toContain(
      "final captures that Worker.visual or Worker.operations saved",
    )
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

  test("Reviewer.artifact is a sonnet agent, and the root lists it with the sonnet roles, not the haiku ones", () => {
    expect(field(agent("reviewer-artifact")?.content ?? "", "model")).toBe("sonnet")
    expect(field(agent("reviewer-artifact")?.content ?? "", "effort")).toBe("xhigh")
    expect(field(agent("reviewer-audit")?.content ?? "", "model")).toBe("haiku")
    const routing = read(`${CLAUDE}/root`, "routing.md")
    const haiku = routing.split("\n").find((line) => line.startsWith("- Haiku")) ?? ""
    const sonnet = routing.split("\n").find((line) => line.startsWith("- Sonnet")) ?? ""
    expect(haiku).toContain("Reviewer.audit")
    expect(haiku).not.toContain("Reviewer.artifact")
    expect(sonnet).toContain("the artifact, code, testing and security reviews")
    const requirements = REQUIREMENTS
    expect(requirements).toContain("(Reviewer.artifact) goes to a sonnet route")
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
        "Audit text a model reads",
        "`<example>` tags",
      ],
      "state-mode": [
        "set the mode with `holyagent-cli state mode <mode>`",
        "`git ls-files .holyagent ':!.holyagent/config.json'`",
        "in one shared worktree",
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
    // The root keeps the full-task rule for briefs; the real-check rule for an outside agent lives
    // in the instruction-writing skill, which the host lists by description.
    const briefs = read(`${CLAUDE}/root`, "instruction-guidelines.md")
    expect(briefs).toContain("could a colleague with no context act on it")
    expect(ownedSkill("instruction-writing")?.content).toContain(
      "Require one real check against clear criteria before",
    )
  })

  test("every agent prompt, the root's and each specialist's, says 'Respond tersely.'", () => {
    const agents = generated.filter((file) => file.path.includes("/agents/"))
    expect(agents).toHaveLength(ROUTES.length + 1)
    for (const file of agents)
      expect({ path: file.path, found: file.content.includes("Respond tersely.") }).toEqual({
        path: file.path,
        found: true,
      })
    for (const file of agents) expect(read(file.path)).toContain("Respond tersely.")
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
    expect(names).toContain("worker-visual.md")
    expect(names).toContain("worker-implementation.md")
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
    for (const route of ROUTES) expect(withholds(`agents/${route.agent}.md`, "TaskStop")).toBe(true)
    const dispatch = read(`${CLAUDE}/root`, "dispatch.md")
    expect(dispatch).toContain("Honor cancellation or loss of authorization promptly")
    expect(dispatch).toContain("Let valid work finish when repair costs less than a restart")
    expect(dispatch).toContain("Close stopped work with `--outcome stopped`")
    expect(dispatch).not.toMatch(/no polling, steering or stopping/)
    expect(REQUIREMENTS).not.toContain("steering or stopping")
  })

  test("the guide gaps are each stated once, in the file that owns them, and in exactly the agents and skills that need them", () => {
    const once = (text: string, phrase: string) => text.split(phrase).length - 1
    const specialists = ROUTES.map((route) => `agents/${route.agent}.md`)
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
        `${CLAUDE}/root/task-list.md`,
        "Finish authorized work through verification",
        ["agents/holyagent.md"],
      ],
      [
        "G2",
        `${CLAUDE}/root/user-messages.md`,
        "asks for ideas, options or a plan",
        ["agents/holyagent.md"],
      ],
      [
        "G3",
        `${CLAUDE}/specialist/writing-bar.md`,
        "filler sections, redundant summaries or boilerplate",
        ["agents/reviewer-artifact.md", "agents/worker-implementation.md"],
      ],
      [
        "G4",
        `${CLAUDE}/specialist/scope.md`,
        "seems mistaken or a better approach exists",
        specialists,
      ],
    ]
    for (const [gap, path, phrase, files] of gaps) {
      expect({ gap, count: once(read(path), phrase) }).toEqual({ gap, count: 1 })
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

  test("the rules for changing files reach the write-capable roles only, and every specialist can report a broken environment", () => {
    const rules = read(`${CLAUDE}/specialist`, WRITER_SECTION).trim()
    for (const route of ROUTES) {
      const text = agent(route.agent)?.content ?? ""
      expect({ agent: route.agent, copies: text.split(rules).length - 1 }).toEqual({
        agent: route.agent,
        copies: route.mutability === "ScopedWrite" ? 1 : 0,
      })
      // What only a writer can use stays out of the read-only prompts, wherever it was written.
      if (route.mutability === "ReadOnly")
        for (const rule of ["Write only inside your ownership paths", "End by saving `git diff"])
          expect({ agent: route.agent, rule, found: text.includes(rule) }).toEqual({
            agent: route.agent,
            rule,
            found: false,
          })
      expect({ agent: route.agent, env: text.includes("Never work around it silently") }).toEqual({
        agent: route.agent,
        env: true,
      })
    }
  })

  test("the writing bar is in the implementation writer and the artifact reviewer once, and nowhere else", () => {
    const bar = read(`${CLAUDE}/specialist`, WRITING_BAR_SECTION).trim()
    for (const route of ROUTES) {
      const text = agent(route.agent)?.content ?? ""
      const wanted = ["worker-implementation", "reviewer-artifact"].includes(route.agent)
      expect({ agent: route.agent, copies: text.split(bar).length - 1 }).toEqual({
        agent: route.agent,
        copies: wanted ? 1 : 0,
      })
    }
    for (const role of ["worker-implementation", "reviewer-artifact"])
      for (const name of ROLE_SECTIONS[role] ?? [])
        expect(read(`${CLAUDE}/${roleFolder(role)}`, name)).not.toContain("State each rule once")
  })

  test("the context-file rule is in the implementation writer, the artifact reviewer and the instruction-writing skill only, convention first", () => {
    const rule = "codebase overviews"
    for (const route of ROUTES) {
      const wanted = ["worker-implementation", "reviewer-artifact"].includes(route.agent)
      const text = agent(route.agent)?.content ?? ""
      expect({ agent: route.agent, rule: text.includes(rule) }).toEqual({
        agent: route.agent,
        rule: wanted,
      })
      if (wanted) {
        expect(text).toContain("The repository's own convention for context files comes first")
        expect(text).toContain("only when the user ask")
      }
    }
    expect(agent("holyagent")?.content.includes(rule)).toBe(false)
    const skill = ownedSkill("instruction-writing")
    expect(skill?.content).toContain("tree listings, versions, PR status")
    expect(skill?.content).toContain("Respect explicit project conventions")
    expect(skill?.content).toContain("keep existing user files unless an authorized edit")
    expect(skill?.content).toContain("Use `AGENTS.md` as the canonical file")
    const requirements = REQUIREMENTS
    expect(requirements).toContain("arXiv 2602.11988")
    expect(requirements).toContain("no general success improvement and a higher inference cost")
  })

  test("the mergeability table names exactly the dimensions the runtime stores", () => {
    const table = read(`${CLAUDE}/specialist`, "merge-ready.md")
      .split("\n")
      .filter((line) => line.startsWith("| ") && !line.startsWith("| Dimension"))
      .map((line) => line.split("|")[1]?.trim() ?? "")
      .filter((name) => /^[a-z][a-z-]*$/.test(name))
    expect(table).toEqual([...Dimension.literals])
  })

  test("the hooks, signing and history rewrite rules have one source file that the root prompt embeds once, after its version-control rules", () => {
    const rules = read(CLAUDE, HISTORY_RULES_FILE.replace("../", "")).trim()
    expect(ROOT_SECTIONS.indexOf(HISTORY_RULES_FILE)).toBe(
      ROOT_SECTIONS.indexOf("version-control.md") + 1,
    )
    const root = agent("holyagent")?.content ?? ""
    expect(root.split(rules).length - 1).toBe(1)
    // They continue the bullet list of the version-control rules, with no blank line between.
    expect(root.slice(0, root.indexOf(rules))).toMatch(/\n- [^\n]*\n$/)
    for (const route of ROUTES)
      expect({ agent: route.agent, holds: agent(route.agent)?.content.includes(rules) }).toEqual({
        agent: route.agent,
        holds: false,
      })
    // The root's own version-control file leaves them to the shared file.
    for (const line of rules.split("\n"))
      expect(read(`${CLAUDE}/root`, "version-control.md")).not.toContain(line.slice(2))
  })

  test("the specialist count in the manifests and the docs is the route table's", () => {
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
    expect(DESCRIPTION).toContain(` ${word} specialists `)
    for (const path of [
      "packages/integrations/claude/dist/holyagent/.claude-plugin/plugin.json",
      MARKETPLACE_PATH,
    ])
      expect(read(path)).toContain(DESCRIPTION)
    // Every count of the roster that a page states, in words or digits, is the route table's.
    const count = new RegExp(
      `\\b(${[...words, "\\d+"].join("|")}) (?:specialists|route agents|agent names)\\b`,
      "gi",
    )
    const pages = [
      "README.md",
      "docs/README.md",
      "docs/decisions.md",
      "docs/development.md",
      "docs/hooks.md",
      "docs/pi/claude-parity.md",
    ]
    for (const path of pages) {
      const wrong = [...read(path).matchAll(count)]
        .map((match) => match[1]?.toLowerCase())
        .filter((found) => found !== word && found !== String(ROUTES.length))
      expect({ path, wrong }).toEqual({ path, wrong: [] })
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

test("Claude roles name owned skills for the Skill tool and the host lists them natively", () => {
  const root = agent("holyagent")?.content ?? ""
  for (const route of ROUTES) {
    const prompt = agent(route.agent)?.content ?? ""
    for (const entry of OWNED_SKILLS)
      expect(prompt.includes(CLAUDE_SKILLS.reference(entry.name))).toBe(
        entry.roles.includes(route.roleTask),
      )
    // A role that is routed a skill has the Skill tool to load it; no other role gains it, but the
    // roles that start with a built-in review.
    expect(withholds(`agents/${route.agent}.md`, "Skill")).toBe(
      !OWNED_SKILLS.some((entry) => entry.roles.includes(route.roleTask)) &&
        !["Reviewer.code", "Reviewer.security"].includes(route.roleTask),
    )
    const needsDocumentation = [
      "Librarian.lookup",
      "Librarian.research",
      "Worker.implementation",
      "Worker.integration",
      "Worker.debugging",
    ].some((role) => role === route.roleTask)
    expect(prompt.includes("## Library documentation")).toBe(needsDocumentation)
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
