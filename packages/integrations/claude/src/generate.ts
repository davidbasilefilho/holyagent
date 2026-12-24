import { join } from "node:path"

import { BASE_AGENTS } from "@holyagent/core/domain/route.ts"
import { PLUGIN_VERSION_FILE } from "@holyagent/core/setup/plugin-copy.ts"
import { CLOUD_SETUP_COMMAND } from "@holyagent/core/setup/settings.ts"
import { Effect } from "effect"

import { bundleModule } from "../../../runtime/src/bundle.ts"
import { CHILD_TOOL_MATCHER } from "../../../runtime/src/cli/cloud-children.ts"
import {
  DESIGN_CORE_PATH,
  instructionsFile,
  type SkillFile,
  skillFiles,
  skillCategories,
  standaloneSkillFiles,
  validateOwnedSkills,
} from "../../../runtime/src/instructions/skills.ts"
import { bundleSetupTui } from "../../../runtime/src/setup/tui/build.ts"
import { TUI_BUNDLE, TUI_SOURCE } from "../../../runtime/src/setup/tui/files.ts"
import packageJson from "../package.json" with { type: "json" }
import { agentFiles } from "./agents.ts"
import {
  CLAUDE_FAMILY,
  DIST_DIRECTORY,
  type GeneratedFile,
  generatedNote,
  jsonText,
  noteInFrontmatter,
  PLUGIN_NAME,
  PLUGIN_DIRECTORY,
  readSource,
  REPOSITORY,
  ROOT_PLUGIN_DIRECTORY,
  SKILLS_FOLDER,
} from "./files.ts"
import { bundleSplit, CHUNK_FOLDER } from "./split.ts"

/** The marketplace file at the repository root. */
export const MARKETPLACE_PATH = ".claude-plugin/marketplace.json"

/**
 * Every path the build writes, relative to the repository root: the marketplace, which Claude Code
 * reads at the repository root, and the built plugin. The build removes these before it writes and
 * touches nothing else; the commit hook stages exactly these.
 */
export const GENERATED_PATHS: ReadonlyArray<string> = [MARKETPLACE_PATH, DIST_DIRECTORY]

const SOURCES = `${PLUGIN_DIRECTORY}/src`

// Private host entry for hooks and the retained plugin setup command.
const CLI_SOURCE = "packages/runtime/src/cli/main.ts"
const AGENT_CLI_SOURCE = "packages/runtime/src/cli/agent-main.ts"
// The entry of the PreToolUse rules hook: it exits outside a cloud session before loading anything.
const CLOUD_GATE_SOURCE = "packages/runtime/src/cli/cloud-gate.ts"
// What the gate starts in a cloud session: the rules hook alone, not the CLI. The prompt hook of the
// rules runs it directly.
const ROOT_RULES_SOURCE = "packages/runtime/src/cli/root-rules-main.ts"
// The entry of the hooks that read the project: the hook commands of the CLI, without the rest.
const HOOK_SOURCE = "packages/runtime/src/cli/hook-main.ts"
// The entry of the PreToolUse workflow hook: the same answer as the CLI's, with only what it needs.
const WORKFLOW_HOOK_SOURCE = "packages/runtime/src/cli/workflow-main.ts"
// The entry of the PreToolUse destructive Git hook, which runs before shell calls that mention git
// or merge a pull request with gh.
const DESTRUCTIVE_GIT_SOURCE = "packages/runtime/src/cli/destructive-git-main.ts"

/** The English words for the counts a specialist roster can have, indexed by the count. */
const COUNT_WORDS: ReadonlyArray<string> = [
  "no",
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

/**
 * The description of the plugin, in the plugin and marketplace manifests. The base agent count is
 * the route table's, so the text cannot drift from the roster.
 */
export const DESCRIPTION = `A root agent that plans work as Intents and Assignments and ${COUNT_WORDS[BASE_AGENTS.length] ?? String(BASE_AGENTS.length)} tiered base agents it dispatches, with a CLI that keeps their state.`

const inPlugin = (path: string) => `${ROOT_PLUGIN_DIRECTORY}/${path}`

/** A plugin's folder below {@link DIST_DIRECTORY}, relative to the repository root. */
export const pluginDirectory = (name: string): string => `${DIST_DIRECTORY}/${name}`

/** A plugin the marketplace lists: its name, which is its folder's, and its description. */
interface Plugin {
  readonly name: string
  readonly description: string
}

/**
 * A plugin's manifest, `.claude-plugin/plugin.json` at its folder's root. Neither it nor the
 * marketplace entry names a version: Claude Code installs an update only when the version it
 * computes changes, and with none named that is the commit, so every push to a channel reaches the
 * people on it. With one named, two builds of the same version are one to it and the update of a
 * development install does nothing
 * (https://code.claude.com/docs/en/plugins/loading#versions-and-updates).
 */
const pluginManifest = ({ name, description }: Plugin): GeneratedFile => ({
  path: `${pluginDirectory(name)}/.claude-plugin/plugin.json`,
  content: jsonText({
    name,
    description,
    author: { name: "davidbasilefilho" },
    license: "Apache-2.0",
  }),
})

/**
 * The root plugin's manifest, version file and settings, and the marketplace, which lists the root
 * plugin and then each category plugin, every one a sibling folder below {@link DIST_DIRECTORY}.
 */
const manifests = (categories: ReadonlyArray<Plugin>): ReadonlyArray<GeneratedFile> => {
  const plugins = [{ name: PLUGIN_NAME, description: DESCRIPTION }, ...categories]
  return [
    pluginManifest({ name: PLUGIN_NAME, description: DESCRIPTION }),
    { path: inPlugin(PLUGIN_VERSION_FILE), content: `${packageJson.version}\n` },
    { path: inPlugin("settings.json"), content: jsonText({ agent: PLUGIN_NAME }) },
    {
      path: MARKETPLACE_PATH,
      content: jsonText({
        name: PLUGIN_NAME,
        owner: { name: "davidbasilefilho" },
        description: DESCRIPTION,
        plugins: plugins.map(({ name, description }) => ({
          name,
          source: `./${pluginDirectory(name)}`,
          description,
        })),
      }),
    },
  ]
}

const SCRIPTS = "${CLAUDE_PLUGIN_ROOT}/scripts"

/**
 * One hook in exec form: Claude Code resolves `bun` on PATH and spawns it with these arguments, no
 * shell on any platform (https://code.claude.com/docs/en/hooks, "Exec form and shell form"), so the
 * hooks run on Windows without a POSIX shell. `bun.exe` is a real executable, which exec form needs
 * there, and the host substitutes `${CLAUDE_PLUGIN_ROOT}` into each argument as plain text, so a
 * path with spaces stays one argument. The flags are those of the `sh` wrapper: no `.env` and an
 * empty config file, so the project's `.env` and `bunfig.toml` cannot change the CLI.
 */
const hookCommand = (
  name: string,
  extra: Readonly<Record<string, unknown>> = {},
  script = "hook.js",
) => ({
  type: "command",
  command: "bun",
  args: [
    "--no-env-file",
    `--config=${SCRIPTS}/empty-bunfig.toml`,
    `${SCRIPTS}/${script}`,
    "hook",
    name,
  ],
  timeout: 10,
  ...extra,
})

/**
 * The tools the `PreToolUse` rules hook skips. They observe, look up or keep a task list and change
 * nothing, so a main thread can take its late rules at the next tool that acts, and each call to
 * one saves a Bun start (a bare start locally; in a cloud session the CLI bundle load as well). A
 * tool not named here, MCP tools and tools added later included, still gets the hook.
 */
export const RULES_GATE_SKIPPED_TOOLS: ReadonlyArray<string> = [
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

/**
 * The matcher of the `PreToolUse` rules hook: every tool except those of
 * {@link RULES_GATE_SKIPPED_TOOLS}. The host tests a matcher with `RegExp.prototype.test`,
 * unanchored, once it holds a character beyond letters, digits, `_`, `-`, space, `,` and `|`
 * (https://code.claude.com/docs/en/hooks, "Matcher patterns"), so the `^` anchors the lookahead and
 * the `$` inside it makes each skipped name a whole one (`Read` does not skip
 * `ReadMcpResourceTool`).
 */
export const RULES_GATE_MATCHER = `^(?!(?:${RULES_GATE_SKIPPED_TOOLS.join("|")})$)`

/**
 * The shell tools the destructive Git hook covers, each with the `if` rules that start it only for
 * a call whose command mentions git or merges with gh (https://code.claude.com/docs/en/hooks,
 * "Common fields"): a rule is a filter on the call, so a command without the words never starts a
 * process. A rule names one tool, so each tool has a group of its own, and a rule holds one
 * pattern, so `gh pr merge --delete-branch`, which never says git, has a rule of its own.
 */
export const DESTRUCTIVE_GIT_TOOLS: ReadonlyArray<string> = ["Bash", "PowerShell"]

// The command patterns that start the destructive Git hook, one `if` rule each per tool.
const DESTRUCTIVE_GIT_PATTERNS: ReadonlyArray<string> = ["*git*", "*gh*merge*"]

/**
 * The seven hooks. The session hook adds the state of the project (and, after a resume or
 * compaction, the reconcile result). The rules hook, on the first prompt of a main thread that did
 * not get the rules at its start (the session hook's output can arrive late or never), adds them
 * once; in a claude.ai cloud session, where the plugin's hooks can join after the first prompt, it
 * also runs before each tool that can act (the matcher leaves out the read-only ones), through the
 * gate that exits elsewhere without loading the CLI. Specialists already receive the
 * version-control rules in their agent file. The workflow hook runs `onFailure: block`, because a
 * failure there would let an unvetted workflow through unexamined. The PostToolUse hook for Agent
 * records the agent of a dispatched launch and reports its own failures to the root as context,
 * since it authorizes nothing; the one for the host's cloud-session tools notes each child cloud
 * session the root creates, and says nothing, so the Stop hook can wait for it. The Stop hook
 * reminds the root of the Assignments its session left Running, only when the host reports nothing
 * running; it blocks nothing and a failure in it is silent, so it has no `onFailure`. The
 * destructive Git hook asks the user to confirm a shell call that runs `git reset --hard` and the
 * like, or `gh pr merge --delete-branch`, and in auto mode only one that changes a remote; it never
 * denies or allows, and a failure in it lets the call go on to the normal permission flow.
 */
const hooks = (): GeneratedFile => ({
  path: inPlugin("hooks/hooks.json"),
  content: jsonText({
    hooks: {
      SessionStart: [
        {
          matcher: "startup|resume|clear|compact",
          hooks: [hookCommand("session-start")],
        },
      ],
      UserPromptSubmit: [{ hooks: [hookCommand("root-rules", {}, "root-rules.js")] }],
      PreToolUse: [
        {
          matcher: "Workflow",
          hooks: [hookCommand("workflow", { onFailure: "block" }, "workflow-hook.js")],
        },
        {
          matcher: RULES_GATE_MATCHER,
          hooks: [hookCommand("root-rules", {}, "cloud-gate.js")],
        },
        ...DESTRUCTIVE_GIT_TOOLS.map((tool) => ({
          matcher: tool,
          hooks: DESTRUCTIVE_GIT_PATTERNS.map((pattern) =>
            hookCommand(
              "destructive-git",
              { if: `${tool}(${pattern})` },
              "destructive-git-hook.js",
            ),
          ),
        })),
      ],
      PostToolUse: [
        { matcher: "Agent", hooks: [hookCommand("agent-launch")] },
        { matcher: CHILD_TOOL_MATCHER, hooks: [hookCommand("cloud-child")] },
      ],
      Stop: [{ hooks: [hookCommand("stop-reminder")] }],
    },
  }),
})

/**
 * The `/holyagent:setup` skill, a prompt that runs `holyagent setup` and reports. It is a skill,
 * not a legacy `commands/` entry, and the model may load it: the SessionStart line asks the root to
 * load it when setup is incomplete, so its short description joins every session's context.
 * `${CLAUDE_PLUGIN_ROOT}` is substituted in the body
 * (https://code.claude.com/docs/en/plugins-reference, "Environment variables"); the docs do not say
 * it is in `allowed-tools`, so that rule matches the bun call by its script names instead.
 */
const setupSkill = async (): Promise<ReadonlyArray<GeneratedFile>> => {
  const source = `${SOURCES}/setup-skill.md`
  return [
    {
      path: inPlugin(`${SKILLS_FOLDER}/setup/SKILL.md`),
      content: noteInFrontmatter(
        (await readSource(source)).replaceAll("{{CLOUD_SETUP_COMMAND}}", CLOUD_SETUP_COMMAND),
        source,
      ),
    },
  ]
}

/**
 * The one source of the shared design core, relative to the repository root: the Claude family's
 * copy of the runtime's {@link DESIGN_CORE_PATH}.
 */
export const DESIGN_CORE_FILE = instructionsFile(CLAUDE_FAMILY, DESIGN_CORE_PATH)

const AUDIT_SECTION = /^## Auditing instructions\n[\s\S]*?(?=^## |(?![\s\S]))/m

const HOST_AUDIT =
  "To audit existing text, use Claude Code's own prompt audit, which only proposes edits: `/doctor prompt-audit` for the project's instruction files and skills, and the `claude-api` skill's `prompt-audit` for system prompts and other prompt files.\n"

/**
 * The skills with the audit section of `instruction-writing` replaced by the audit Claude Code
 * ships. The section stays in the family's source, because a host without such a command still
 * needs it. A skill that lacks the section fails the build, so a renamed heading cannot ship both.
 */
export const withHostAudit = (files: ReadonlyArray<SkillFile>): ReadonlyArray<SkillFile> =>
  files.map((file) => {
    if (file.path !== "instruction-writing/SKILL.md") return file
    if (!AUDIT_SECTION.test(file.content))
      throw new Error(`${file.path} has no "Auditing instructions" section to replace`)
    return { ...file, content: file.content.replace(AUDIT_SECTION, HOST_AUDIT) }
  })

/** The skills of the Claude family, from the runtime's shared skill generator. */
const ownedSkills = (): Promise<ReadonlyArray<SkillFile>> =>
  Effect.runPromise(skillFiles(CLAUDE_FAMILY, generatedNote)).then((files) => {
    validateOwnedSkills(files)
    return withHostAudit(files)
  })

/**
 * Every owned skill as a native skill of the plugin, `skills/<name>/SKILL.md`, which the host lists
 * under the plugin's namespace and the roles load through the Skill tool.
 */
const skills = (files: ReadonlyArray<SkillFile>): ReadonlyArray<GeneratedFile> =>
  files.map(({ path, content }) => ({ path: inPlugin(`${SKILLS_FOLDER}/${path}`), content }))

/**
 * Each category of standalone skills as a plugin of its own, a sibling of the root plugin, with a
 * manifest and the category's skills and nothing else: no agents, hooks, settings or scripts, so
 * installing one never brings the root or its state along. The marketplace lists these plugins
 * after the root plugin.
 */
const categoryPlugins = async (): Promise<{
  readonly plugins: ReadonlyArray<Plugin>
  readonly files: ReadonlyArray<GeneratedFile>
}> => {
  const categories = await Effect.runPromise(skillCategories())
  if (categories.some(({ name }) => name === PLUGIN_NAME))
    throw new Error(`a skill category cannot share the root plugin's name: ${PLUGIN_NAME}`)
  const own = withHostAudit(
    await Effect.runPromise(standaloneSkillFiles(CLAUDE_FAMILY, generatedNote)),
  )
  const categoryOf = (skill: string): string =>
    categories.find(({ skills: members }) => members.includes(skill))?.name ?? ""
  return {
    plugins: categories,
    files: [
      ...categories.map(pluginManifest),
      ...own.map(({ path, content }) => ({
        path: `${pluginDirectory(categoryOf(path.split("/")[0] ?? ""))}/${SKILLS_FOLDER}/${path}`,
        content,
      })),
    ],
  }
}

/** The CLI as one file for Bun, bundled the way every generated runtime is. */
const bundle = (source: string): Promise<string> =>
  Effect.runPromise(
    bundleModule(join(REPOSITORY, source), {
      target: "bun",
      note: generatedNote(source),
    }),
  )

/**
 * The agent CLI as an entry and the chunks it loads on demand (see {@link bundleSplit}): the Codex
 * cloud setup that its help lists keeps the setup screen out of every start.
 */
const agentCli = async (): Promise<ReadonlyArray<GeneratedFile>> => {
  const { entry, chunks } = await Effect.runPromise(
    bundleSplit(join(REPOSITORY, AGENT_CLI_SOURCE), generatedNote(AGENT_CLI_SOURCE)),
  )
  return [
    { path: inPlugin("scripts/holyagent-cli.js"), content: entry },
    ...chunks.map(({ path, content }) => ({ path: inPlugin(`scripts/${path}`), content })),
  ]
}

const scripts = async (): Promise<ReadonlyArray<GeneratedFile>> => {
  const [shebang = "", ...wrapper] = (await readSource(`${SOURCES}/wrapper.sh`)).split("\n")
  const toml = await readSource(`${SOURCES}/empty-bunfig.toml`)
  return [
    {
      path: inPlugin("scripts/holyagent"),
      content: [shebang, `# ${generatedNote(`${SOURCES}/wrapper.sh`)}`, ...wrapper].join("\n"),
      executable: true,
    },
    // A chunk finds the empty config in its own folder, as the entries do in theirs.
    ...["scripts/empty-bunfig.toml", `scripts/${CHUNK_FOLDER}/empty-bunfig.toml`].map((path) => ({
      path: inPlugin(path),
      content: `# ${generatedNote(`${SOURCES}/empty-bunfig.toml`)}\n${toml}`,
    })),
    { path: inPlugin("scripts/holyagent.js"), content: await bundle(CLI_SOURCE) },
    ...(await agentCli()),
    { path: inPlugin("scripts/hook.js"), content: await bundle(HOOK_SOURCE) },
    { path: inPlugin("scripts/cloud-gate.js"), content: await bundle(CLOUD_GATE_SOURCE) },
    { path: inPlugin("scripts/root-rules.js"), content: await bundle(ROOT_RULES_SOURCE) },
    { path: inPlugin("scripts/workflow-hook.js"), content: await bundle(WORKFLOW_HOOK_SOURCE) },
    {
      path: inPlugin("scripts/destructive-git-hook.js"),
      content: await bundle(DESTRUCTIVE_GIT_SOURCE),
    },
    {
      path: inPlugin(`scripts/${TUI_BUNDLE}`),
      content: await Effect.runPromise(bundleSetupTui(REPOSITORY, generatedNote(TUI_SOURCE))),
    },
  ]
}

/** Every generated file, in path order. The same sources always give the same files. */
export const generate = async (): Promise<ReadonlyArray<GeneratedFile>> => {
  const owned = await ownedSkills()
  const categories = await categoryPlugins()
  return [
    ...manifests(categories.plugins),
    hooks(),
    ...(await agentFiles()),
    ...(await setupSkill()),
    ...skills(owned),
    ...categories.files,
    ...(await scripts()),
  ].toSorted((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
}
