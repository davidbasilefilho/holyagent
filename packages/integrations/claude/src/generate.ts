import { join } from "node:path"

import { Effect } from "effect"

import { bundleModule } from "../../../runtime/src/bundle.ts"
import { ROUTES } from "../../../runtime/src/domain/route.ts"
import {
  DESIGN_CORE_PATH,
  type SkillFile,
  skillFiles,
  STANDALONE_SKILLS,
  standaloneSkillFiles,
  validateOwnedSkills,
} from "../../../runtime/src/instructions/skills.ts"
import { bundleSetupTui } from "../../../runtime/src/setup/tui/build.ts"
import { TUI_BUNDLE, TUI_SOURCE } from "../../../runtime/src/setup/tui/files.ts"
import packageJson from "../package.json" with { type: "json" }
import { agentFiles, PLUGIN_NAME } from "./agents.ts"
import {
  DIST_DIRECTORY,
  type GeneratedFile,
  generatedNote,
  INSTRUCTIONS_DIRECTORY,
  jsonText,
  noteInFrontmatter,
  PLUGIN_DIRECTORY,
  readSource,
  REPOSITORY,
  SKILLS_FOLDER,
} from "./files.ts"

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
// The entry of the PreToolUse rules hook: it exits outside a cloud session before loading the CLI.
const CLOUD_GATE_SOURCE = "packages/runtime/src/cli/cloud-gate.ts"
// The entry of the PreToolUse workflow hook: the same answer as the CLI's, with only what it needs.
const WORKFLOW_HOOK_SOURCE = "packages/runtime/src/cli/workflow-main.ts"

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
 * The description of the plugin, in the plugin and marketplace manifests. The specialist count is
 * the route table's, so the text cannot drift from the roster.
 */
export const DESCRIPTION = `A root agent that plans work as Intents and Assignments and ${COUNT_WORDS[ROUTES.length] ?? String(ROUTES.length)} specialists it dispatches, with a CLI that keeps their state.`

const inPlugin = (path: string) => `${DIST_DIRECTORY}/${path}`

/**
 * The folder, relative to the repository root, below which each standalone skill is a plugin of its
 * own (`<name>/.claude-plugin/plugin.json` and `<name>/skills/<name>/SKILL.md`). It sits inside the
 * built plugin so the one generated path covers it, and outside the plugin's `skills/` folder so
 * the root plugin never loads these copies.
 */
export const STANDALONE_DIRECTORY = inPlugin("standalone")

/** A standalone skill's plugin: its name, which is the skill's, and its description. */
interface StandalonePlugin {
  readonly name: string
  readonly description: string
}

const manifests = (standalone: ReadonlyArray<StandalonePlugin>): ReadonlyArray<GeneratedFile> => [
  {
    path: inPlugin(".claude-plugin/plugin.json"),
    content: jsonText({
      name: PLUGIN_NAME,
      version: packageJson.version,
      description: DESCRIPTION,
      author: { name: "davidbasilefilho" },
      license: "Apache-2.0",
    }),
  },
  { path: inPlugin("settings.json"), content: jsonText({ agent: PLUGIN_NAME }) },
  {
    path: MARKETPLACE_PATH,
    content: jsonText({
      name: PLUGIN_NAME,
      owner: { name: "davidbasilefilho" },
      description: DESCRIPTION,
      plugins: [
        {
          name: PLUGIN_NAME,
          source: `./${DIST_DIRECTORY}`,
          description: DESCRIPTION,
          version: packageJson.version,
        },
        ...standalone.map(({ name, description }) => ({
          name,
          source: `./${STANDALONE_DIRECTORY}/${name}`,
          description,
          version: packageJson.version,
        })),
      ],
    }),
  },
]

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
  script = "holyagent.js",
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
 * The four hooks. The session hook adds the state of the project (and, after a resume or
 * compaction, the reconcile result). The rules hook, on the first prompt of a main thread that did
 * not get the rules at its start (the session hook's output can arrive late or never), adds them
 * once; in a claude.ai cloud session, where the plugin's hooks can join after the first prompt, it
 * also runs before each tool that can act (the matcher leaves out the read-only ones), through the
 * gate that exits elsewhere without loading the CLI. Specialists already receive the
 * version-control rules in their agent file. The workflow hook runs `onFailure: block`, because a
 * failure there would let an unvetted workflow through unexamined. The PostToolUse hook records the
 * agent of a dispatched launch, runs only for the Agent tool, and reports its own failures to the
 * root as context, since it authorizes nothing.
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
      UserPromptSubmit: [{ hooks: [hookCommand("root-rules")] }],
      PreToolUse: [
        {
          matcher: "Workflow",
          hooks: [hookCommand("workflow", { onFailure: "block" }, "workflow-hook.js")],
        },
        {
          matcher: RULES_GATE_MATCHER,
          hooks: [hookCommand("root-rules", {}, "cloud-gate.js")],
        },
      ],
      PostToolUse: [{ matcher: "Agent", hooks: [hookCommand("agent-launch")] }],
    },
  }),
})

/**
 * The `/holyagent:setup` skill, a prompt that runs `holyagent setup` and shows its report. It is a
 * skill, not a legacy `commands/` entry, and only the user invokes it (`disable-model-invocation`):
 * it writes settings, and a skill the model cannot invoke adds no description to every session's
 * context. `${CLAUDE_PLUGIN_ROOT}` is substituted in the body
 * (https://code.claude.com/docs/en/plugins-reference, "Environment variables"); the docs do not say
 * it is in `allowed-tools`, so that rule matches the bun call by its script names instead.
 */
const setupSkill = async (): Promise<ReadonlyArray<GeneratedFile>> => {
  const source = `${SOURCES}/setup-skill.md`
  return [
    {
      path: inPlugin(`${SKILLS_FOLDER}/setup/SKILL.md`),
      content: noteInFrontmatter(await readSource(source), source),
    },
  ]
}

/**
 * The one source of the shared design core, relative to the repository root: the Claude family's
 * copy of the runtime's {@link DESIGN_CORE_PATH}.
 */
export const DESIGN_CORE_FILE = `${INSTRUCTIONS_DIRECTORY}/${DESIGN_CORE_PATH}`

/** The skills of the Claude family, from the runtime's shared skill generator. */
const ownedSkills = (): Promise<ReadonlyArray<SkillFile>> =>
  Effect.runPromise(skillFiles("claude-5.5", generatedNote)).then((files) => {
    validateOwnedSkills(files)
    return files
  })

/**
 * Every owned skill as a native skill of the plugin, `skills/<name>/SKILL.md`, which the host lists
 * under the plugin's namespace and the roles load through the Skill tool.
 */
const skills = (files: ReadonlyArray<SkillFile>): ReadonlyArray<GeneratedFile> =>
  files.map(({ path, content }) => ({ path: inPlugin(`${SKILLS_FOLDER}/${path}`), content }))

/** The `description` of a generated skill, which the catalog writes as a JSON string. */
const descriptionOf = (name: string, content: string): string => {
  const quoted = /^description: (".*")$/m.exec(content)?.[1]
  if (quoted === undefined) throw new Error(`skill ${name} has no description line`)
  return String(JSON.parse(quoted))
}

/**
 * Each standalone skill as a plugin of its own, with a manifest and nothing else: no agents, hooks,
 * settings or scripts, so installing one never brings the root or its state along. The marketplace
 * lists these plugins next to the root plugin.
 */
const standalone = async (
  files: ReadonlyArray<SkillFile>,
): Promise<{
  readonly plugins: ReadonlyArray<StandalonePlugin>
  readonly files: ReadonlyArray<GeneratedFile>
}> => {
  const own = await Effect.runPromise(standaloneSkillFiles(files))
  const plugins = STANDALONE_SKILLS.map((name) => ({
    name,
    description: descriptionOf(
      name,
      own.find(({ path }) => path === `${name}/SKILL.md`)?.content ?? "",
    ),
  }))
  return {
    plugins,
    files: [
      ...plugins.map(({ name, description }) => ({
        path: `${STANDALONE_DIRECTORY}/${name}/.claude-plugin/plugin.json`,
        content: jsonText({
          name,
          version: packageJson.version,
          description,
          author: { name: "davidbasilefilho" },
          license: "Apache-2.0",
        }),
      })),
      ...own.map(({ path, content }) => ({
        path: `${STANDALONE_DIRECTORY}/${path.split("/")[0]}/skills/${path}`,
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

const scripts = async (): Promise<ReadonlyArray<GeneratedFile>> => {
  const [shebang = "", ...wrapper] = (await readSource(`${SOURCES}/wrapper.sh`)).split("\n")
  const toml = await readSource(`${SOURCES}/empty-bunfig.toml`)
  return [
    {
      path: inPlugin("scripts/holyagent"),
      content: [shebang, `# ${generatedNote(`${SOURCES}/wrapper.sh`)}`, ...wrapper].join("\n"),
      executable: true,
    },
    {
      path: inPlugin("scripts/empty-bunfig.toml"),
      content: `# ${generatedNote(`${SOURCES}/empty-bunfig.toml`)}\n${toml}`,
    },
    { path: inPlugin("scripts/holyagent.js"), content: await bundle(CLI_SOURCE) },
    { path: inPlugin("scripts/holyagent-cli.js"), content: await bundle(AGENT_CLI_SOURCE) },
    { path: inPlugin("scripts/cloud-gate.js"), content: await bundle(CLOUD_GATE_SOURCE) },
    { path: inPlugin("scripts/workflow-hook.js"), content: await bundle(WORKFLOW_HOOK_SOURCE) },
    {
      path: inPlugin(`scripts/${TUI_BUNDLE}`),
      content: await Effect.runPromise(bundleSetupTui(REPOSITORY, generatedNote(TUI_SOURCE))),
    },
  ]
}

/** Every generated file, in path order. The same sources always give the same files. */
export const generate = async (): Promise<ReadonlyArray<GeneratedFile>> => {
  const owned = await ownedSkills()
  const alone = await standalone(owned)
  return [
    ...manifests(alone.plugins),
    hooks(),
    ...(await agentFiles()),
    ...(await setupSkill()),
    ...skills(owned),
    ...alone.files,
    ...(await scripts()),
  ].toSorted((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
}
