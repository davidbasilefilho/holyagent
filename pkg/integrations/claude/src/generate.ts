import { join } from "node:path"

import { BASE_AGENTS } from "@holyagent/core/domain/route.ts"
import { CHILD_THREAD, SPECIALIST_LOCK_MATCHER } from "@holyagent/core/domain/t3.ts"
import { PLUGIN_VERSION_FILE } from "@holyagent/core/setup/plugin-copy.ts"
import { CLOUD_SETUP_COMMAND } from "@holyagent/core/setup/settings.ts"
import { Effect } from "effect"

import { bundleModule } from "../../../runtime/src/bundle.ts"
import {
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
import { GITHUB, type Site } from "./aot-record.ts"
import { buildId, programSource } from "./aot-source.ts"
import { LAUNCHED } from "./aot.ts"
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
const CLI_SOURCE = "pkg/runtime/src/cli/main.ts"
const AGENT_CLI_SOURCE = "pkg/runtime/src/cli/agent-main.ts"
// What the gate starts in a cloud session: the rules hook alone, not the CLI. The prompt hook of the
// rules runs it directly.
const ROOT_RULES_SOURCE = "pkg/runtime/src/cli/root-rules-main.ts"
// The entry of the hooks that read the project: the hook commands of the CLI, without the rest.
const HOOK_SOURCE = "pkg/runtime/src/cli/hook-main.ts"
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
 * The root plugin's manifest and version file, and the marketplace, which lists the root plugin and
 * then each category plugin, every one a sibling folder below {@link DIST_DIRECTORY}.
 */
const manifests = (categories: ReadonlyArray<Plugin>): ReadonlyArray<GeneratedFile> => {
  const plugins = [{ name: PLUGIN_NAME, description: DESCRIPTION }, ...categories]
  return [
    pluginManifest({ name: PLUGIN_NAME, description: DESCRIPTION }),
    { path: inPlugin(PLUGIN_VERSION_FILE), content: `${packageJson.version}\n` },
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

/** One hook that the program in Blood answers, once it is ready (`start-hook.sh`). */
const nativeHookCommand = (name: string, script = "hook.js") => ({
  type: "command",
  command: "sh",
  args: [`${SCRIPTS}/start-hook.sh`, script, name],
  timeout: 10,
})

/**
 * The hooks. The session hook adds the state of the project (and, after a resume or compaction, the
 * reconcile result). The rules hook, on the first prompt of a main thread that did not get the
 * rules at its start (the session hook's output can arrive late or never), adds them once. Before a
 * tool that a specialist may have no use for, it denies the tool in a thread T3 Code opened for
 * one, through a script that ends at once everywhere else. Before a Bash call that sleeps, and no
 * other, it denies a long wait in the foreground of a main thread. The Stop hook reminds the root
 * of the Assignments its session left Running, only when the host reports nothing running; it
 * blocks nothing and a failure in it is silent.
 */
const hooks = (): GeneratedFile => ({
  path: inPlugin("hooks/hooks.json"),
  content: jsonText({
    hooks: {
      SessionStart: [
        {
          matcher: "startup|resume|clear|compact|fork",
          hooks: [nativeHookCommand("session-start")],
        },
      ],
      UserPromptSubmit: [{ hooks: [nativeHookCommand("root-rules", "root-rules.js")] }],
      PreToolUse: [
        {
          matcher: SPECIALIST_LOCK_MATCHER,
          hooks: [
            {
              type: "command",
              command: "sh",
              args: [`${SCRIPTS}/specialist-lock.sh`, "root-rules"],
              timeout: 10,
            },
          ],
        },
        {
          matcher: "Agent",
          hooks: [
            {
              type: "command",
              command: "sh",
              args: [`${SCRIPTS}/agent-model.sh`],
              timeout: 10,
            },
          ],
        },
        {
          matcher: "Bash",
          hooks: [
            {
              type: "command",
              if: "Bash(sleep *)",
              command: "sh",
              args: [`${SCRIPTS}/wait-lock.sh`],
              timeout: 10,
            },
          ],
        },
      ],
      Stop: [{ hooks: [nativeHookCommand("stop-reminder")] }],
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

/** The skills of the Claude family, from the runtime's shared skill generator. */
const ownedSkills = (): Promise<ReadonlyArray<SkillFile>> =>
  Effect.runPromise(skillFiles(CLAUDE_FAMILY, generatedNote)).then((files) => {
    validateOwnedSkills(files)
    return files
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
  const own = await Effect.runPromise(standaloneSkillFiles(CLAUDE_FAMILY, generatedNote))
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
const bundle = (source: string, define: Readonly<Record<string, string>> = {}): Promise<string> =>
  Effect.runPromise(
    bundleModule(join(REPOSITORY, source), {
      target: "bun",
      note: generatedNote(source),
      define,
    }),
  )

/** A shell script of the sources, with the note that it is generated below its first line. */
const shellScript = async (name: string): Promise<string> => {
  const [shebang = "", ...rest] = (await readSource(`${SOURCES}/${name}`)).split("\n")
  return [shebang, `# ${generatedNote(`${SOURCES}/${name}`)}`, ...rest].join("\n")
}

/**
 * The scripts that start and fetch the ahead-of-time build named `id`: one launcher under the name
 * of each script in {@link LAUNCHED}, whose JavaScript is `<name>.bundle.js`, the start of the
 * hooks the program in Blood answers, what finds that program, and the download. They carry the id
 * and the site, so no setting can point them at another build.
 */
export const aotScripts = async (
  id: string,
  site: Site = GITHUB,
): Promise<ReadonlyArray<GeneratedFile>> => {
  const define = { AOT_ID: JSON.stringify(id) }
  const launcher = await bundle(`${SOURCES}/launch.ts`, define)
  return [
    ...LAUNCHED.map((name) => ({ path: inPlugin(`scripts/${name}.js`), content: launcher })),
    { path: inPlugin("scripts/start-hook.sh"), content: await shellScript("start-hook.sh") },
    {
      path: inPlugin("scripts/native.sh"),
      content: `# ${generatedNote(`${SOURCES}/native.sh`)}\n${(await readSource(`${SOURCES}/native.sh`)).replace("{{AOT_ID}}", id)}`,
    },
    {
      path: inPlugin("scripts/aot-fetch.js"),
      content: await bundle(`${SOURCES}/aot-fetch-main.ts`, {
        ...define,
        AOT_SITE: JSON.stringify(site),
      }),
    },
  ]
}

/**
 * The agent CLI as an entry and the chunks it loads on demand (see {@link bundleSplit}): the Codex
 * cloud setup that its help lists keeps the setup screen out of every start.
 */
const agentCli = async (): Promise<ReadonlyArray<GeneratedFile>> => {
  const { entry, chunks } = await Effect.runPromise(
    bundleSplit(join(REPOSITORY, AGENT_CLI_SOURCE), generatedNote(AGENT_CLI_SOURCE)),
  )
  return [
    { path: inPlugin("scripts/holyagent-cli.bundle.js"), content: entry },
    ...chunks.map(({ path, content }) => ({ path: inPlugin(`scripts/${path}`), content })),
  ]
}

const scripts = async (): Promise<ReadonlyArray<GeneratedFile>> => {
  const wrapper = await shellScript("wrapper.sh")
  const toml = await readSource(`${SOURCES}/empty-bunfig.toml`)
  return [
    ...["scripts/holyagent", "scripts/holyagent-cli"].map((path) => ({
      path: inPlugin(path),
      content: wrapper,
      executable: true,
    })),
    // A chunk finds the empty config in its own folder, as the entries do in theirs.
    ...["scripts/empty-bunfig.toml", `scripts/${CHUNK_FOLDER}/empty-bunfig.toml`].map((path) => ({
      path: inPlugin(path),
      content: `# ${generatedNote(`${SOURCES}/empty-bunfig.toml`)}\n${toml}`,
    })),
    ...(await aotScripts(await buildId(await Effect.runPromise(programSource)))),
    { path: inPlugin("scripts/holyagent.bundle.js"), content: await bundle(CLI_SOURCE) },
    ...(await agentCli()),
    { path: inPlugin("scripts/hook.bundle.js"), content: await bundle(HOOK_SOURCE) },
    ...(await Promise.all(
      ["agent-model.sh", "specialist-lock.sh", "wait-lock.sh"].map(async (name) => ({
        path: inPlugin(`scripts/${name}`),
        content: (await shellScript(name)).replace("{{CHILD_THREAD}}", CHILD_THREAD),
      })),
    )),
    { path: inPlugin("scripts/root-rules.bundle.js"), content: await bundle(ROOT_RULES_SOURCE) },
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
    ...agentFiles(),
    ...(await setupSkill()),
    ...skills(owned),
    ...categories.files,
    ...(await scripts()),
  ].toSorted((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
}
