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
  validateOwnedGuidance,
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
const hookCommand = (name: string, extra: Readonly<Record<string, unknown>> = {}) => ({
  type: "command",
  command: "bun",
  args: [
    "--no-env-file",
    `--config=${SCRIPTS}/empty-bunfig.toml`,
    `${SCRIPTS}/holyagent.js`,
    "hook",
    name,
  ],
  timeout: 10,
  ...extra,
})

/**
 * The rules that start the version-control reminder: a Bash command with `git` and then `commit`
 * (or `push`) anywhere in it. Probed by hand against Claude Code 2.1.310 (the tested version is the
 * one in `docs/requirements.md`), these match `git -C d commit`, `sudo git push`, `env X=1 git
 * commit`, `bash -c 'git push'`, `timeout 5 git push`, `xargs git commit` and the same inside `&&`
 * lists, subshells and substitutions, and they match no command without both words, so `npm test`
 * or `git status` spawn nothing. `holyagent vcs commit` and `vcs pr` commit and open pull requests
 * without `git` in the command line, so the words `vcs commit` and `vcs pr` start it too (not `vcs`
 * and `pr` far apart, which any command with `vcs` and a word that contains `pr` would match); the
 * hook then checks the words itself. The reminder is context only, so a command that hides the
 * words (a variable, a git alias, a script) just gets none.
 */
const GIT_COMMIT = "Bash(*git*commit*)"
const GIT_PUSH = "Bash(*git*push*)"
const VCS_COMMIT = "Bash(*vcs commit*)"
const VCS_PR = "Bash(*vcs pr*)"

/**
 * The five hooks. The session hook adds the state of the project (and, after a resume or
 * compaction, the reconcile result). The rules hook, on the first prompt or tool call of a main
 * thread that did not get the rules at its start (the session hook's output can arrive late or
 * never), adds them once; it has no matcher, so it sees every tool. Specialists already receive the
 * version-control rules in their agent file. The PreToolUse reminder adds context to a Bash command
 * that mentions git commit or push or runs `vcs commit` or `vcs pr`; it does not block. The
 * workflow hook runs `onFailure: block`, because a failure there would let an unvetted workflow
 * through unexamined. The PostToolUse hook records the agent of a dispatched launch, runs only for
 * the Agent tool, and reports its own failures to the root as context, since it authorizes
 * nothing.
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
          matcher: "Bash",
          hooks: [
            hookCommand("vcs-reminder", { if: GIT_COMMIT }),
            hookCommand("vcs-reminder", { if: GIT_PUSH }),
            hookCommand("vcs-reminder", { if: VCS_COMMIT }),
            hookCommand("vcs-reminder", { if: VCS_PR }),
          ],
        },
        { matcher: "Workflow", hooks: [hookCommand("workflow", { onFailure: "block" })] },
        { hooks: [hookCommand("root-rules")] },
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
      path: inPlugin("skills/setup/SKILL.md"),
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
    validateOwnedGuidance(files)
    return files
  })

/** Every owned skill as private guidance, which the roles read by path and the host never lists. */
const guidance = (files: ReadonlyArray<SkillFile>): ReadonlyArray<GeneratedFile> =>
  files.map(({ path, content }) => ({
    path: inPlugin(`guidance/claude-5.5/${path}`),
    content,
  }))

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
    {
      path: inPlugin(`scripts/${TUI_BUNDLE}`),
      content: await Effect.runPromise(bundleSetupTui(REPOSITORY, generatedNote(TUI_SOURCE))),
    },
  ]
}

/** Every generated file, in path order. The same sources always give the same files. */
export const generate = async (): Promise<ReadonlyArray<GeneratedFile>> => {
  const skills = await ownedSkills()
  const alone = await standalone(skills)
  return [
    ...manifests(alone.plugins),
    hooks(),
    ...(await agentFiles()),
    ...(await setupSkill()),
    ...guidance(skills),
    ...alone.files,
    ...(await scripts()),
  ].toSorted((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
}
