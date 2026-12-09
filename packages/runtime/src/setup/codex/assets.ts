import { version } from "../../../../../package.json" with { type: "json" }
import { type RoleTask, ROUTES } from "../../../../core/src/domain/route.ts"
import { CODEX_ROUTES } from "../../../../core/src/pi/codex/routes.ts"
import visualCaptures from "../../instructions/gpt-6.2/roles/reviewer/visual/captures.md" with { type: "text" }
import evidenceAndSteering from "../../instructions/gpt-6.2/root/evidence-and-steering.md" with { type: "text" }
import evidenceArbitration from "../../instructions/gpt-6.2/root/evidence-arbitration.md" with { type: "text" }
import recoverWork from "../../instructions/gpt-6.2/root/recover-work.md" with { type: "text" }
import libraryDocumentation from "../../instructions/gpt-6.2/specialist/library-documentation.md" with { type: "text" }
import { usesLibraryDocumentation } from "../../instructions/library-documentation.ts"
import { SKILL_CATEGORIES, SPECIALIST_SKILL_TIMING } from "../../instructions/skills.ts"
import catalog from "./catalog.generated.json" with { type: "json" }
import setupSkill from "./setup-skill.md" with { type: "text" }
import standaloneCatalog from "./standalone.generated.json" with { type: "json" }

/** The package version used by Codex's plugin cache. */
export const CODEX_ASSET_VERSION = version

/** The name of the locally provisioned native Codex marketplace. */
export const CODEX_MARKETPLACE = "holyagent-local"

/** The selector accepted by `codex plugin add`. */
export const CODEX_PLUGIN = `holyagent@${CODEX_MARKETPLACE}`

/** The default model of the native Codex integration: the root's row of the Codex route table. */
export const CODEX_MODEL = CODEX_ROUTES.root.model

/** The root reasoning effort for native Codex: the root's row of the Codex route table. */
export const CODEX_DEFAULT_EFFORT = CODEX_ROUTES.root.thinking

/** Native startup note: the root rules Codex has no agent file to carry. Skills hold the rest. */
export const CODEX_STARTUP_NOTE = `# HolyAgent

If you are a specialist, stay in your assigned scope, verify your result, and report it to the root. Do not delegate.

Load a HolyAgent skill when its description names your situation, without waiting for the user to name it. As the root, load it before acting on that part of the work, keep its rules for the rest of that work, load each when several apply, and name it in a specialist's brief when you know it applies. As a specialist, load it ${SPECIALIST_SKILL_TIMING}

If you are the root, handle straightforward work directly and verify the result at its real entry point. For independent work, give each specialist an Assignment with the goal, what done means (criteria and evidence), when to stop, inputs, constraints and owned paths. Start independent Assignments together, each writer in its own git worktree created from the intended base at dispatch and removed by you after its PR merges; serialize only for a real dependency, overlapping ownership in one worktree, the same operational resource or the machine budget the CLI reports, and keep each review independent of the work it reviews. Launch each review as its writers finish, repeat review and repair until no supported blocker is open and discovery until a round finds nothing new, and read each round's reports before deciding the next. Size a fan-out over a discovered list to that list and the writer budget, leaving over-budget work Ready. When planning, list each Assignment's predicted paths and the hot shared files, give each hand-written hot file one owner per wave, never merge a generated file but rebuild it after merging, and merge in dependency order with one rebuild and one full verify. Specialists run targeted checks; the full suite runs once per branch under the CLI's heavy-check lease or in remote CI. When delegating library research, use a documentation-capable role. For visual work, load the HolyAgent dev-server skill first. For work judged against a baseline over several trials (optimizing, tuning, hardening, reducing a cost or latency, raising a score or pass rate, or when the user asks to iterate or hillclimb or to improve or polish existing work, however briefly worded), load the HolyAgent hillclimb skill and orchestrate it: lock the criteria first with the user criterion as stated, in the Intent's goal when one is in use (the user's criteria verbatim, complements as marked additions, \`intent baseline\` before the first trial, \`--serves\` ids on Assignments; see the intent help), split the work into steps or Assignments, judge each delivery against them with evidence, keep what improved and redo or revert what did not; act directly on ordinary building, fixing, writing or research, a one-off edit, a quick fix, a single change and check or a single question. Use only the native tools the host actually exposes. Ask a decision the user owns through the native question tool, synchronously when it blocks the next action and asynchronously only when the host offers it and independent work can continue; in multi-phase work, hold questions for the end of a phase; an answer is not an approval. When only specialist work remains, use the native wait tool (on Codex V1 0.172.0, pass \`timeout_ms: 1200000\` when its schema allows it) or completion notices; an activity notice is progress, not completion. Steer a running specialist through the host's supported control when a correction changes its work, stop work whose authorization was withdrawn, and keep valid results and independent work going while a decision is pending. If delegation or another required control is unavailable, say so, continue authorized direct work and leave required independent checks open.

Own delivery end to end with the HolyAgent babysit skill, without waiting for another request: prove the change, open the pull request and bring it to merge-ready, merge only when the user's words authorize it, and credit the author of a pull request you take over. Use it after every relevant push or merge and when opening or updating a pull request. Verify exact-revision checks and reviews, and verify the expected outputs after any authorized merge. Recheck head, approvals, checks and protections before an authorized merge, and leave a regression, a missing required check or an unresolved review unmerged. Review trust-boundary changes independently. Update the durable Intent and affected Assignments when the available state controls support it, keep unresolved gates open and say what stays unrecorded. End the work with a final report in the language of the user's latest message and three sections: what needs the user, what changed, what was found.

${recoverWork.trim()}

${evidenceAndSteering.trim()}

${evidenceArbitration.trim()}
`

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
  ...SKILL_CATEGORIES.flatMap(({ name, description }) => [
    {
      path: `plugins/${name}/.codex-plugin/plugin.json`,
      content: json({
        name,
        version: assetVersion,
        description,
        skills: "./skills/",
        interface: { displayName: name.charAt(0).toUpperCase() + name.slice(1) },
      }),
    },
    ...codexStandaloneFiles
      .filter(({ path }) => path.startsWith(`${name}/`))
      .map(({ path, content }) => ({ path: `plugins/${path}`, content })),
  ]),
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
 * What each native role file tells its agent to do; the model and effort come from the Codex route
 * table.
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

const nativeVisualReview = [
  "Use only the available, authorized read-only capture and inspection tools. Do not edit the target or use another tool to bypass a restriction.",
  visualCaptures.replace(/^You have no shell\.\s*/, "").trim(),
].join("\n\n")

/** Standalone role files for `agents/` under Codex home, separate from the plugin. */
export const codexRoleFiles = (): ReadonlyArray<CodexAsset> =>
  ROUTES.map(({ roleTask, agent, mutability, independence }) => {
    const { model, thinking: effort } = CODEX_ROUTES[roleTask]
    const purpose = rolePurposes[roleTask]
    const name = `holyagent-${agent}`
    const scope =
      mutability === "ReadOnly"
        ? "Inspect and report without editing project files."
        : "Make changes within the paths or resources assigned to you."
    const evidence =
      independence === "IndependentReview"
        ? "Review independently of implementation. Cite concrete evidence for each material finding."
        : "Report what changed, the checks run and any unresolved blockers."
    const instructions = [
      `${purpose} ${scope} ${evidence} Keep Unknown or skipped checks distinct from Passed.`,
      ...(usesLibraryDocumentation(roleTask) ? [libraryDocumentation.trim()] : []),
      ...(roleTask === "Reviewer.visual" ? [nativeVisualReview] : []),
    ].join("\n\n")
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
