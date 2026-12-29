import { join } from "node:path"

import { Effect } from "effect"

import rootPackage from "../../../../package.json" with { type: "json" }
import { bundleModule } from "../../../runtime/src/bundle.ts"
import { PI_ROOT_PLACEHOLDER } from "../../../runtime/src/hooks/pi-context.ts"
import type { Family } from "../../../runtime/src/instructions/families.ts"
import { jsonText } from "../../../runtime/src/instructions/generated.ts"
import { skillFiles, validateOwnedSkills } from "../../../runtime/src/instructions/skills.ts"
import { NATIVE, nativeApproval, programFile, SYSTEM } from "../../../runtime/src/native/aot.ts"
import {
  SHELL_EXTERNAL,
  withoutSqlite,
  withoutUndici,
} from "../../../runtime/src/pi/bash/bundle.ts"
import { SHELL_BUNDLE } from "../../../runtime/src/pi/bash/protocol.ts"
import { PI_SKILLS_FOLDER } from "../../../runtime/src/pi/skills.ts"
import { PROMPT_TEMPLATES } from "../../../runtime/src/prompts/index.ts"
import { bundleSetupTui } from "../../../runtime/src/setup/tui/build.ts"
import { TUI_BUNDLE, TUI_SOURCE } from "../../../runtime/src/setup/tui/files.ts"
import { frontmatter } from "../../claude/src/agents.ts"
import { buildId, programSource } from "../../claude/src/aot-source.ts"
import packageJson from "../package.json" with { type: "json" }
import { agentFiles } from "./agents.ts"
import { bunFlags } from "./bun-flags.ts"
import { EXTRA_PI_FAMILIES, FAMILIES_FOLDER, familyAgents, familySkills } from "./families.ts"
import {
  DIST_DIRECTORY,
  type GeneratedFile,
  generatedNote,
  PI_FAMILY,
  readSource,
  REPOSITORY,
  SOURCES,
  STANDALONE_DIRECTORY,
} from "./files.ts"
import { PLUGIN_DATA } from "./program.ts"

export { PI_FAMILY }

/**
 * Every path the build writes, relative to the repository root. The build removes these before it
 * writes and touches nothing else; the commit hook stages exactly these.
 */
export const GENERATED_PATHS: ReadonlyArray<string> = [DIST_DIRECTORY, STANDALONE_DIRECTORY]

/** The extension's source file, relative to the repository root. */
export const EXTENSION_SOURCE = `${SOURCES}/extension.ts`

/** The built extension, relative to the package folder: the file Pi loads from `extensions/`. */
export const EXTENSION_OUTPUT = "extensions/holyagent.js"

/** The description of the package in its manifest. */
export const DESCRIPTION =
  "HolyAgent for Pi: its skills, its specialists and an extension, built from the shared holyagent runtime."

/**
 * The runtime entry the package bundles as `scripts/holyagent.js`: the CLI, plus the `config`
 * command that loads the HolyAgent config for the extension, which runs under Node.
 */
export const RUNTIME_SOURCE = "pkg/runtime/src/hooks/pi-entry.ts"

/** The public CLI entry, which enables interactive setup. */
export const PUBLIC_SOURCE = "pkg/runtime/src/hooks/pi-public-entry.ts"

/** The noninteractive agent CLI shipped beside the public installer. */
export const AGENT_SOURCE = "pkg/runtime/src/hooks/pi-agent-entry.ts"

const AGENT_BIN_SOURCE = `${SOURCES}/agent-bin.js`
const PUBLIC_BIN_SOURCE = `${SOURCES}/public-bin.js`
const LAUNCHER_SOURCE = `${SOURCES}/launcher.js`

/** What each `bin` file starts with instead of `env node`: it finds the Node that runs the rest. */
const NODE_SOURCE = `${SOURCES}/node.sh`

/**
 * The entry the package bundles as `scripts/just-bash.js` (see `SHELL_BUNDLE`): the shell process
 * the extension starts with Bun for each bash call, with just-bash inside. A bundle of its own,
 * apart from the CLI, so a move of the just-bash pin changes this file and no other.
 */
export const SHELL_SOURCE = "pkg/runtime/src/pi/bash/entry.ts"

/** The folders and files of the built package, which its manifest lists as the package's files. */
export const PACKAGE_FILES: ReadonlyArray<string> = [
  "agents",
  "extensions",
  FAMILIES_FOLDER,
  "prompts",
  "scripts",
  PI_SKILLS_FOLDER,
]

// The wrapper and its empty Bun config are the Claude plugin's, shared so the two cannot differ.
const WRAPPER_SOURCE = "pkg/integrations/claude/src/wrapper.sh"
const BUNFIG_SOURCE = "pkg/integrations/claude/src/empty-bunfig.toml"

// The one place the wrapper names the plugin: a hint for a run by bare name.
const WRAPPER_PLUGIN_ROOT = "${CLAUDE_PLUGIN_ROOT}"

/**
 * The packages Pi supplies to every extension and skill, which a package declares as peer
 * dependencies and never bundles (Pi's `docs/packages.md`, "Declare dependencies"). Read from this
 * package's `peerDependencies`, so the manifest is the one list.
 */
export const HOST_MODULES: ReadonlyArray<string> = Object.keys(packageJson.peerDependencies)

const inPackage = (path: string) => `${DIST_DIRECTORY}/${path}`

/**
 * The manifest of the built package. The `pi-package` keyword makes it a Pi package, and the `pi`
 * key lists its resource folders, relative to the package root, which is where a `pi install` of
 * the built folder looks; Pi ignores `pi.subagents`, which `@tintinweb/pi-subagents` reads for the
 * folder of specialist agent files. The runtime modules remain wildcard peer dependencies supplied
 * by the host. Their optional metadata lets a package manager install the standalone CLI while
 * leaving the existing Pi installation in charge of the extension's runtime modules. Runtime
 * dependencies supply the public setup renderer. Pi features are installed separately according to
 * the user's configuration.
 */
export const manifest = (): GeneratedFile => ({
  path: inPackage("package.json"),
  content: jsonText({
    name: "holyagent",
    version: packageJson.version,
    description: DESCRIPTION,
    license: "Apache-2.0",
    author: "davidbasilefilho",
    repository: {
      type: "git",
      url: "https://github.com/davidbasilefilho/holyagent",
      directory: "pkg/integrations/pi/dist",
    },
    type: "module",
    // The floor of the Node fallback (see `NODE_FLOOR` in `launcher.js`); Pi's own Node is newer.
    engines: { node: ">=22.13.0" },
    bin: {
      holyagent: "./scripts/holyagent-public-bin.js",
      "holyagent-cli": "./scripts/holyagent-cli-bin.js",
    },
    keywords: ["pi-package"],
    files: PACKAGE_FILES,
    pi: {
      extensions: ["./extensions"],
      // The first-pass review templates, which a person runs as `/code-review` and `/security-review`.
      prompts: ["./prompts"],
      // `@tintinweb/pi-subagents` loads the specialists from the folder this key names.
      subagents: { agents: ["./agents"] },
    },
    dependencies: {
      "@opentui/core": rootPackage.devDependencies["@opentui/core"],
      "@opentui/solid": rootPackage.devDependencies["@opentui/solid"],
      "solid-js": rootPackage.devDependencies["solid-js"],
    },
    peerDependencies: packageJson.peerDependencies,
    peerDependenciesMeta: Object.fromEntries(
      HOST_MODULES.map((name) => [name, { optional: true }]),
    ),
  }),
})

/**
 * Bundles an extension source to one ES module for Pi's Node runtime. The host modules and their
 * subpaths stay imports: Pi supplies them, and a bundled copy would create duplicate classes and
 * registries. Bun's module comments go, so the text is the same from every working directory.
 * Returns the module text, led by the note that names its source.
 */
export const bundleExtension = (
  entrypoint: string,
  source: string,
  define: Readonly<Record<string, string>> = {},
): Promise<string> =>
  Effect.runPromise(
    bundleModule(entrypoint, {
      target: "node",
      note: generatedNote(source),
      external: HOST_MODULES.flatMap((name) => [name, `${name}/*`]),
      define,
    }),
  )

const buildOfProgram = async () => buildId(await Effect.runPromise(programSource))

/** The name of the build whose program in Blood this package's code runs, for the code to know it. */
const buildName = async () => ({ AOT_ID: JSON.stringify(await buildOfProgram()) })

const LAUNCHER_PROGRAM = "const PROGRAM = undefined"

/** The launcher, which is no bundle, with the place of that program written into it. */
const launcher = async (): Promise<string> => {
  const text = await readSource(LAUNCHER_SOURCE)
  if (!text.includes(LAUNCHER_PROGRAM))
    throw new Error(`${LAUNCHER_SOURCE} no longer has \`${LAUNCHER_PROGRAM}\` for the generator`)
  const program = programFile(
    `${PLUGIN_DATA}/aot`,
    await buildOfProgram(),
    NATIVE.replace(SYSTEM, "{system}"),
  )
  const places = [program, nativeApproval(program)].map((path) => `  ${JSON.stringify(path)},\n`)
  return text.replace(LAUNCHER_PROGRAM, `const PROGRAM = [\n${places.join("")}]`)
}

const extension = async (): Promise<GeneratedFile> => ({
  path: inPackage(EXTENSION_OUTPUT),
  content: await bundleExtension(
    join(REPOSITORY, EXTENSION_SOURCE),
    EXTENSION_SOURCE,
    await buildName(),
  ),
})

/**
 * The just-bash shell as one file, led by the note that names its source. It is built for Node,
 * which Bun also runs at the same speed, because the extension starts it on Node when no Bun is
 * found: a build for Bun would leave `undici` an import of Bun's own, which Node cannot resolve
 * beside the file.
 */
const shell = (): Promise<string> =>
  Effect.runPromise(
    bundleModule(join(REPOSITORY, SHELL_SOURCE), {
      target: "node",
      note: generatedNote(SHELL_SOURCE),
      external: SHELL_EXTERNAL,
      plugins: [withoutSqlite, withoutUndici],
    }),
  )

/**
 * The runtime as one file for Bun, like the Claude plugin's `holyagent.js`: Bun's module comments
 * go, so the text is the same on every machine, and the note that names the source follows Bun's
 * `// @bun` pragma, which stays first after the shebang. The launchers and the extension run the
 * same file on Node when no Bun is found; the code reaches Bun only through the runtime layer
 * (`pkg/core/src/platform/`), so the file loads on both.
 */
const runtime = async (source: string): Promise<string> =>
  Effect.runPromise(
    bundleModule(join(REPOSITORY, source), {
      target: "bun",
      note: generatedNote(source),
      define: await buildName(),
    }),
  )

// The wrapper's line that starts Bun. The generator writes it from `bunFlags`, so the flags are
// those the extension passes when it starts Bun itself.
const WRAPPER_EXEC = /^exec "\$bun" .*$/m

/**
 * The wrapper's line that starts Bun on the bundled CLI, with the flags of `bunFlags` in the
 * shell's words (`$here` is the wrapper's folder).
 */
const wrapperExecLine = (): string =>
  ["exec", '"$bun"', ...bunFlags('"$here/empty-bunfig.toml"'), '"$here/holyagent.js"', '"$@"'].join(
    " ",
  )

const scripts = async (): Promise<ReadonlyArray<GeneratedFile>> => {
  const [shebang = "", ...wrapper] = (await readSource(WRAPPER_SOURCE)).split("\n")
  const bin = async (name: string, source: string): Promise<GeneratedFile> => {
    const [, ...body] = (await readSource(source)).split("\n")
    return {
      path: inPackage(`scripts/${name}`),
      content: `${await readSource(NODE_SOURCE)}// ${generatedNote(source)}\n${body.join("\n")}`,
      executable: true,
    }
  }
  if (!WRAPPER_EXEC.test(wrapper.join("\n")))
    throw new Error(`${WRAPPER_SOURCE} no longer has the line that starts Bun for the generator`)
  const text = wrapper.join("\n").replace(WRAPPER_EXEC, wrapperExecLine)
  if (!text.includes(WRAPPER_PLUGIN_ROOT))
    throw new Error(
      `${WRAPPER_SOURCE} no longer names ${WRAPPER_PLUGIN_ROOT} for the generator to replace`,
    )
  return [
    {
      path: inPackage("scripts/holyagent"),
      content: [
        shebang,
        `# ${generatedNote(WRAPPER_SOURCE)}`,
        text.replaceAll(WRAPPER_PLUGIN_ROOT, PI_ROOT_PLACEHOLDER),
      ].join("\n"),
      executable: true,
    },
    {
      path: inPackage("scripts/empty-bunfig.toml"),
      content: `# ${generatedNote(BUNFIG_SOURCE)}\n${await readSource(BUNFIG_SOURCE)}`,
    },
    { path: inPackage("scripts/holyagent.js"), content: await runtime(RUNTIME_SOURCE) },
    {
      path: inPackage("scripts/holyagent-public.js"),
      content: await runtime(PUBLIC_SOURCE),
      executable: true,
    },
    {
      path: inPackage("scripts/holyagent-cli.js"),
      content: await runtime(AGENT_SOURCE),
      executable: true,
    },
    await bin("holyagent-cli-bin.js", AGENT_BIN_SOURCE),
    await bin("holyagent-public-bin.js", PUBLIC_BIN_SOURCE),
    {
      path: inPackage("scripts/launcher.js"),
      content: `// ${generatedNote(LAUNCHER_SOURCE)}\n${await launcher()}`,
    },
    { path: inPackage(`scripts/${SHELL_BUNDLE}`), content: await shell() },
    {
      path: inPackage(`scripts/${TUI_BUNDLE}`),
      content: await Effect.runPromise(bundleSetupTui(REPOSITORY, generatedNote(TUI_SOURCE))),
    },
  ]
}

/**
 * The folder of the runtime that holds the first-pass prompt sources, relative to the repository
 * root.
 */
export const PROMPTS_SOURCE = "pkg/runtime/src/prompts"

/**
 * One prompt template for each of the package's first-pass reviews, which Pi loads from the
 * `prompts` folder the manifest names. The file is the runtime's source, which the Pi launcher also
 * reads, with the generated note added to its frontmatter.
 */
const promptFiles = (): ReadonlyArray<GeneratedFile> =>
  PROMPT_TEMPLATES.map(({ name, head, body }) => ({
    path: inPackage(`prompts/${name}.md`),
    content: `${frontmatter(generatedNote(`${PROMPTS_SOURCE}/${name}.md`), head)}\n${body}\n`,
  }))

/**
 * A family's skills as native Pi skills, `skills/<family>/<name>/SKILL.md`. The manifest lists no
 * skill folder: the extension adds the one the active model's family selects when Pi discovers
 * resources, so a session lists one variant of each skill.
 */
const skills = async (family: Family): Promise<ReadonlyArray<GeneratedFile>> =>
  Effect.runPromise(skillFiles(family, generatedNote)).then((files) => {
    validateOwnedSkills(files)
    return files.map(({ path, content }) => ({
      path: inPackage(`${familySkills(family)}/${path}`),
      content,
    }))
  })

/**
 * The specialist prompts and skills of the families a provider can run besides the package's own,
 * below `families/<family>/`: the extension swaps a session onto them when the config selects a
 * provider with that family.
 */
const otherFamilies = async (family: Family): Promise<ReadonlyArray<GeneratedFile>> =>
  (
    await Promise.all(
      EXTRA_PI_FAMILIES.filter((extra) => extra !== family).map(async (extra) => [
        ...(await agentFiles(extra, undefined, familyAgents(extra))),
        ...(await skills(extra)),
      ]),
    )
  ).flat()

/**
 * Every generated file of the package for a model family, in path order. The standalone skills
 * package is generated by {@link generateStandalone}, next to it.
 */
export const generate = async (family: Family = PI_FAMILY): Promise<ReadonlyArray<GeneratedFile>> =>
  [
    manifest(),
    await extension(),
    ...(await agentFiles(family)),
    ...promptFiles(),
    ...(await scripts()),
    ...(await skills(family)),
    ...(await otherFamilies(family)),
  ].toSorted((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
