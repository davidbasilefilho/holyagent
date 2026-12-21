import { license, version } from "../../../../../package.json" with { type: "json" }
import type { Thinking } from "../../../../core/src/config/schema.ts"
import { type RoleTask, ROUTES } from "../../../../core/src/domain/route.ts"
import { CODEX_ROUTES, SOL } from "../../../../core/src/pi/codex/routes.ts"
import { SKILL_CATEGORIES } from "../../instructions/skills.ts"
import catalog from "./catalog.generated.json" with { type: "json" }
import { codexSpecialistInstructions } from "./instructions.ts"
import setupSkill from "./setup-skill.md" with { type: "text" }
import standaloneCatalog from "./standalone.generated.json" with { type: "json" }

export { CODEX_PROJECT_DOC_BYTES, CODEX_ROOT_TEXT } from "./instructions.ts"

/** The package version used by Codex's plugin cache. */
export const CODEX_ASSET_VERSION = version

/** The name of the locally provisioned native Codex marketplace. */
export const CODEX_MARKETPLACE = "holyagent-local"

/** The selector accepted by `codex plugin add`. */
export const CODEX_PLUGIN = `holyagent@${CODEX_MARKETPLACE}`

/**
 * The name of the marketplace this repository publishes for `codex plugin marketplace add`, which
 * lists the standalone plugins only. It differs from {@link CODEX_MARKETPLACE}, so Codex keeps the
 * two marketplaces, their plugin settings and their caches apart.
 */
export const CODEX_PUBLIC_MARKETPLACE = "holyagent"

/**
 * The folder of the published standalone plugins, relative to the repository root, which is the
 * root of the published marketplace.
 */
export const CODEX_PUBLIC_PLUGINS = "packages/integrations/codex/dist"

/**
 * The marketplace file Codex reads at the repository root of a Git marketplace. It looks for it
 * before `.claude-plugin/marketplace.json`, so a Codex user gets these plugins, not the Claude
 * ones.
 */
export const CODEX_PUBLIC_MARKETPLACE_PATH = ".agents/plugins/marketplace.json"

/**
 * Every path the published marketplace's build writes, relative to the repository root. The build
 * removes these before it writes and touches nothing else, so it never reaches `.agents/skills`,
 * the symlink that holds this repository's own skills.
 */
export const CODEX_PUBLIC_PATHS: ReadonlyArray<string> = [
  CODEX_PUBLIC_MARKETPLACE_PATH,
  CODEX_PUBLIC_PLUGINS,
]

/**
 * The model of the audited root-only V1 mode, the only profile that writes a root model. It is
 * GPT-6.2 Sol, which the verified Codex 0.172.0 catalog lists; the root route is GPT-6.3 Astra
 * (`CODEX_ROUTES.root`), which that catalog lacks, so the mode stays on Sol until its catalog is
 * re-audited on Codex 0.177.0 or later.
 */
export const CODEX_ROOT_ONLY_MODEL = SOL

/** The root reasoning effort of the audited root-only V1 mode. */
export const CODEX_ROOT_ONLY_EFFORT: Thinking = "xhigh"

/** One UTF-8 file to stage under the marketplace root or Codex home. */
export interface CodexAsset {
  readonly path: string
  readonly content: string
}

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`
const plugin = "plugins/holyagent"

/** The shared GPT-6.2 skills and support files embedded for offline setup and export. */
export const codexSkillFiles: ReadonlyArray<CodexAsset> = catalog

/**
 * The standalone skills of GPT-6.2, one plugin folder per category of {@link SKILL_CATEGORIES}:
 * each path is `<category>/skills/<name>/SKILL.md`, below the marketplace's `plugins/` folder.
 */
export const codexStandaloneFiles: ReadonlyArray<CodexAsset> = standaloneCatalog

const entry = (name: string, source: string, category: string) => ({
  name,
  source: { source: "local", path: `./${source}` },
  policy: { installation: "AVAILABLE", authentication: "ON_INSTALL" },
  category,
})

/**
 * The files of the standalone plugins, one folder per category of {@link SKILL_CATEGORIES}: its
 * `.codex-plugin/plugin.json` and its skills. Each path starts with the category's name, so the
 * local and the published marketplace place the same files below their own folder.
 */
const standalonePluginFiles = (assetVersion: string): ReadonlyArray<CodexAsset> =>
  SKILL_CATEGORIES.flatMap(({ name, description }) => [
    {
      path: `${name}/.codex-plugin/plugin.json`,
      content: json({
        name,
        version: assetVersion,
        description,
        skills: "./skills/",
        interface: { displayName: name.charAt(0).toUpperCase() + name.slice(1) },
      }),
    },
    ...codexStandaloneFiles.filter(({ path }) => path.startsWith(`${name}/`)),
  ])

const holyagentFiles = (assetVersion: string): ReadonlyArray<CodexAsset> => [
  {
    path: `${plugin}/.codex-plugin/plugin.json`,
    content: json({
      name: "holyagent",
      version: assetVersion,
      description: "Scope, ownership and evidence for Codex work.",
      skills: "./skills/",
      interface: { displayName: "HolyAgent" },
    }),
  },
  ...codexSkillFiles.map(({ path, content }) => ({ path: `${plugin}/${path}`, content })),
]

/**
 * Files of the marketplace as earlier releases shipped it, with the native HolyAgent plugin alone.
 * Setup recognizes this layout when it adopts a profile an earlier release provisioned.
 */
export const codexHolyAgentOnlyMarketplaceFiles = (
  assetVersion = CODEX_ASSET_VERSION,
): ReadonlyArray<CodexAsset> => [
  {
    path: ".agents/plugins/marketplace.json",
    content: json({
      name: CODEX_MARKETPLACE,
      plugins: [entry("holyagent", plugin, "Productivity")],
    }),
  },
  ...holyagentFiles(assetVersion),
]

/**
 * The skill that sets up HolyAgent for Codex, the counterpart of the Claude plugin's setup skill.
 * It ships in the native plugin of the local marketplace only: it runs the setup commands and holds
 * no instruction of the model families.
 */
export const CODEX_SETUP_SKILL: CodexAsset = {
  path: "skills/setup/SKILL.md",
  content: setupSkill,
}

/**
 * Files of a local marketplace: the native HolyAgent plugin with its {@link CODEX_SETUP_SKILL},
 * then one standalone plugin for each category of skills ({@link SKILL_CATEGORIES}), which needs no
 * HolyAgent state and is available to install on its own. Every plugin manifest carries
 * `assetVersion`, the root package version.
 */
export const codexMarketplaceFiles = (
  assetVersion = CODEX_ASSET_VERSION,
): ReadonlyArray<CodexAsset> => [
  {
    path: ".agents/plugins/marketplace.json",
    content: json({
      name: CODEX_MARKETPLACE,
      plugins: [
        entry("holyagent", plugin, "Productivity"),
        ...SKILL_CATEGORIES.map(({ name }) => entry(name, `plugins/${name}`, "Productivity")),
      ],
    }),
  },
  ...holyagentFiles(assetVersion),
  { path: `${plugin}/${CODEX_SETUP_SKILL.path}`, content: CODEX_SETUP_SKILL.content },
  ...standalonePluginFiles(assetVersion).map(({ path, content }) => ({
    path: `plugins/${path}`,
    content,
  })),
]

/**
 * Files of the marketplace this repository publishes at its root, for `codex plugin marketplace add
 * <owner>/<repo>`: the standalone plugins alone, which need no HolyAgent setup, in the same form
 * the local marketplace lists them. The marketplace sits at {@link CODEX_PUBLIC_MARKETPLACE_PATH}
 * and each plugin below {@link CODEX_PUBLIC_PLUGINS}, with the portable `plugin.json` that Codex
 * prefers for a new package beside the `.codex-plugin/plugin.json` overlay that carries its display
 * name and keeps older Codex builds working. Every manifest carries `assetVersion`, the root
 * package version.
 */
export const codexPublicMarketplaceFiles = (
  assetVersion = CODEX_ASSET_VERSION,
): ReadonlyArray<CodexAsset> => [
  {
    path: CODEX_PUBLIC_MARKETPLACE_PATH,
    content: json({
      name: CODEX_PUBLIC_MARKETPLACE,
      interface: { displayName: "HolyAgent" },
      plugins: SKILL_CATEGORIES.map(({ name }) =>
        entry(name, `${CODEX_PUBLIC_PLUGINS}/${name}`, "Productivity"),
      ),
    }),
  },
  ...SKILL_CATEGORIES.map(({ name, description }) => ({
    path: `${CODEX_PUBLIC_PLUGINS}/${name}/plugin.json`,
    content: json({
      $schema: "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json",
      name,
      version: assetVersion,
      description,
      author: { name: "davidbasilefilho" },
      license,
    }),
  })),
  ...standalonePluginFiles(assetVersion).map(({ path, content }) => ({
    path: `${CODEX_PUBLIC_PLUGINS}/${path}`,
    content,
  })),
]

/**
 * The standalone plugins and the files of the marketplace as the first dev builds shipped it: the
 * native HolyAgent plugin without its setup skill, then the design plugin without `dev-server` and
 * the iteration plugin. The delivery and prompting plugins came later. Setup recognizes this layout
 * when it adopts a profile such a build provisioned.
 */
export const codexTwoCategoryMarketplaceFiles = (
  assetVersion = CODEX_ASSET_VERSION,
): ReadonlyArray<CodexAsset> => {
  const earlier = ["design", "iteration"]
  const later = (path: string) =>
    path === `${plugin}/${CODEX_SETUP_SKILL.path}` ||
    path.startsWith(`plugins/design/skills/dev-server/`) ||
    SKILL_CATEGORIES.some(
      ({ name }) => !earlier.includes(name) && path.startsWith(`plugins/${name}/`),
    )
  return [
    {
      path: ".agents/plugins/marketplace.json",
      content: json({
        name: CODEX_MARKETPLACE,
        plugins: [
          entry("holyagent", plugin, "Productivity"),
          ...earlier.map((name) => entry(name, `plugins/${name}`, "Productivity")),
        ],
      }),
    },
    ...codexMarketplaceFiles(assetVersion)
      .slice(1)
      .filter(({ path }) => !later(path)),
  ]
}

/**
 * What each native role file's `description` tells the root about its agent, which picks a
 * specialist by it; the model and effort come from the Codex route table.
 */
const rolePurposes = {
  "Explorer.map": "Map the requested code paths and point to the files that own them.",
  "Explorer.lookup": "Find a specific fact in the codebase and cite its source.",
  "Explorer.trace": "Trace how the target behavior reaches its callers and effects.",
  "Librarian.lookup": "Find the requested fact in authoritative documentation.",
  "Librarian.research": "Reconcile primary sources and identify unresolved questions.",
  "Worker.mechanical": "Apply the specified mechanical change and check its coverage.",
  "Worker.implementation": "Implement the scoped change and verify its behavior.",
  "Worker.integration": "Connect the components and exercise their normal entry point.",
  "Worker.operations": "Run the scoped operation and report its observed result.",
  "Worker.validation": "Exercise the stated acceptance criteria and record the outcomes.",
  "Worker.debugging": "Isolate the cause of ambiguous behavior and verify the repair.",
  "Worker.visual": "Implement the visual change and inspect it at the intended size.",
  "Reviewer.visual": "Review the rendered artifact and reproduce material visual issues.",
  "Reviewer.code": "Find and prioritize actionable correctness regressions.",
  "Reviewer.testing": "Find material coverage gaps and unreliable verification.",
  "Reviewer.audit": "Check the substantive requirements against observable evidence.",
  "Reviewer.security": "Review security boundaries and substantiate material findings.",
  "Reviewer.artifact": "Review the artifact against its audience and requirements.",
} as const satisfies Record<RoleTask, string>

/**
 * Standalone role files for `agents/` under Codex home, separate from the plugin. Each carries as
 * `developer_instructions` the specialist text the Pi specialist of the same role gets, with
 * Codex's own words (`codexSpecialistInstructions`).
 */
export const codexRoleFiles = (): ReadonlyArray<CodexAsset> =>
  ROUTES.map(({ roleTask, agent }) => {
    const { model, thinking: effort } = CODEX_ROUTES[roleTask]
    const purpose = rolePurposes[roleTask]
    const name = `holyagent-${agent}`
    const instructions = codexSpecialistInstructions(agent)
    return {
      path: `agents/${name}.toml`,
      content: [
        `name = ${JSON.stringify(name)}`,
        `description = ${JSON.stringify(purpose)}`,
        `model = ${JSON.stringify(model)}`,
        `model_reasoning_effort = ${JSON.stringify(effort)}`,
        `developer_instructions = ${JSON.stringify(instructions)}`,
        "",
      ].join("\n"),
    }
  })
