import { basename } from "node:path"

import {
  type AgentKind,
  BASE_AGENTS,
  type BaseAgent,
  ROLE_PURPOSES,
  type Route,
  ROUTES,
  type Tier,
} from "@holyagent/core/domain/route.ts"
import { ROOT_EFFORTS } from "@holyagent/core/setup/settings.ts"
import { Effect } from "effect"

import {
  PRECEDENCE_FILE,
  RECORDS_FILE,
  ROOT_CORE_FILES,
  WRITING_FILE,
} from "../../../runtime/src/instructions/claude-5.5/root-core.ts"
import { FAMILIES, type Family } from "../../../runtime/src/instructions/families.ts"
import {
  embedMateriality,
  instructionsFile,
  MATERIALITY_PATH,
  type SkillAccess,
  skillRouter,
  SPECIALIST_SKILL_TIMING,
  stripCitations,
} from "../../../runtime/src/instructions/skills.ts"
import {
  CLAUDE_FAMILY,
  familyOfModel,
  PLUGIN_NAME,
  ROOT_PLUGIN_DIRECTORY,
  type GeneratedFile,
  generatedNote,
  readSource,
  sourceFolder,
} from "./files.ts"

export { PLUGIN_NAME }

const ROOT_DESCRIPTION =
  "Use as the main-thread agent: it handles small, low-risk work directly, dispatches specialists when warranted, judges results on evidence and owns version control."

/**
 * The built-in tools of Claude Code that an agent definition can grant or deny: the ones a
 * background subagent keeps (per the sub-agents documentation) plus the dispatch, ask and task
 * tools the root uses. Each denylisted agent's `disallowedTools` is this list minus what it is
 * granted, so a grant and its denial cannot drift. MCP tools are not in it: an agent without a
 * `tools` line inherits every MCP tool of the session, custom servers included, with their schemas.
 * The readers and the inspectors therefore list their `tools` instead (see {@link toolsLine}): a
 * reader leaves the MCP tools out and an inspector keeps only the visual servers.
 */
export const BUILTIN_TOOLS: ReadonlyArray<string> = [
  "Agent",
  "Artifact",
  "AskUserQuestion",
  "Bash",
  "Edit",
  "EnterWorktree",
  "ExitWorktree",
  "Glob",
  "Grep",
  "LSP",
  "Monitor",
  "NotebookEdit",
  "PowerShell",
  "Read",
  "SendMessage",
  "Skill",
  "TaskCreate",
  "TaskGet",
  "TaskList",
  "TaskStop",
  "TaskUpdate",
  "TodoWrite",
  "ToolSearch",
  "WebFetch",
  "WebSearch",
  "Workflow",
  "Write",
]

/**
 * Claude Code's own web tools, granted only to the readers: web work is delegated to them, so the
 * root and every writer keep the tools out of their context and prompt cache.
 */
export const NATIVE_WEB_TOOLS: ReadonlyArray<string> = ["WebSearch", "WebFetch"]

/**
 * The built-in tool every denylisted agent keeps: with tool search on, Claude Code loads deferred
 * MCP tools through it, so denying it would cut agents off from the MCP servers they inherit.
 */
const MCP_LOADER = "ToolSearch"

/**
 * The MCP servers an inspector inspects renders through, named whole because an allowlist excludes
 * every MCP tool it does not list: T3's preview and device tools for web and mobile targets,
 * Claude's computer-use tools for a desktop GUI, and the browsers Claude drives (Claude in Chrome
 * and the desktop app's built-in browser) for a page in a real browser.
 */
export const VISUAL_MCP_TOOLS: ReadonlyArray<string> = [
  "mcp__t3-code__*",
  "mcp__computer-use__*",
  "mcp__claude-in-chrome__*",
  "mcp__Claude_Browser__*",
]

/**
 * How the Claude agents reach an owned skill: by its native name through the Skill tool, which the
 * plugin's `skills/` folder lists under the plugin's namespace.
 */
export const CLAUDE_SKILLS: SkillAccess = {
  load: `Load the relevant skill with the Skill tool ${SPECIALIST_SKILL_TIMING}`,
  reference: (name) => `\`${PLUGIN_NAME}:${name}\``,
}

/**
 * The built-in tools of the root: dispatch, ask, tasks (TaskStop stops a running agent or workflow
 * when new information conflicts with it), reading, searching with Grep and Glob, and ordinary file
 * edits.
 */
const ROOT_BUILTINS = [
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
  "Edit",
  "Write",
  "Bash",
  "Grep",
  "Glob",
]

/** The `disallowedTools` value of an agent that is granted `granted`: every built-in tool left over. */
const denylist = (granted: ReadonlyArray<string>): string =>
  BUILTIN_TOOLS.filter((tool) => tool !== MCP_LOADER && !granted.includes(tool)).join(", ")

/**
 * The bullets on hooks, signing and history rewrites, a file of `shared/` as a path relative to
 * `root/`. The root prompt embeds it after its version-control rules and the version-control
 * reminder hook adds the same sentences, so the rules have one source.
 */
export const HISTORY_RULES_FILE = "../shared/history-rules.md"

/**
 * The file of `shared/` that holds how a role searches, as a path relative to `root/` and to
 * `specialist/`. The root prompt embeds it after its workflow rules and the specialist text before
 * its working rules, so the rule has one source.
 */
export const SEARCH_FILE = "../shared/search.md"

/**
 * The sections of the root prompt, as files of `root/` in prompt order. The core opens it; the
 * order is fixed here so that a file's name never decides where its text lands.
 */
export const ROOT_SECTIONS: ReadonlyArray<string> = [
  ...ROOT_CORE_FILES,
  RECORDS_FILE,
  "recover-work.md",
  "user-messages.md",
  "evidence-and-steering.md",
  "routing.md",
  "context.md",
  "workflows.md",
  SEARCH_FILE,
  "assignments.md",
  "version-control.md",
  HISTORY_RULES_FILE,
  "asking.md",
  "skills.md",
]

/**
 * The sections of the conduct every specialist shares, as files of `specialist/` in prompt order;
 * the order of precedence, the writing rule, the rule for state records and the search rule are the
 * files shared with the root prompt.
 */
export const SPECIALIST_SECTIONS: ReadonlyArray<string> = [
  "conduct.md",
  PRECEDENCE_FILE,
  WRITING_FILE,
  RECORDS_FILE,
  "scope.md",
  "state-changes.md",
  SEARCH_FILE,
  "working.md",
  "report.md",
]

/**
 * The rules for changing files (ownership paths, edit tools, bugs met, the saved diff, the method
 * of a change), a file of `specialist/` that only the agents able to write get, after the conduct.
 * The read-only agents have no use for them, so they stay out of those prompts.
 */
export const WRITER_SECTION = "writers.md"

/** The mergeability bar, a file of `specialist/` that the agents which write or review code get. */
export const MERGE_READY_SECTION = "merge-ready.md"

/**
 * The code quality rules (no duplication, performance, readability), a file of `specialist/` that
 * the same agents get, after the mergeability bar.
 */
export const CODE_QUALITY_SECTION = "code-quality.md"

/**
 * Roles that write or review code, or audit an artifact, and take the mergeability bar and the
 * quality rules with them in the agents named after a role (Pi and Codex).
 */
const JUDGING_ROLES: ReadonlySet<string> = new Set([
  "Worker.mechanical",
  "Worker.implementation",
  "Worker.integration",
  "Worker.debugging",
  "Worker.visual",
  "Reviewer.code",
  "Reviewer.testing",
  "Reviewer.artifact",
])

/**
 * The one source of the materiality definition, relative to the repository root: the Claude
 * family's copy of the runtime's {@link MATERIALITY_PATH}.
 */
export const MATERIALITY_FILE = instructionsFile(CLAUDE_FAMILY, MATERIALITY_PATH)

/** The interface inspection rules, a file of `specialist/` for the agents that inspect renders. */
export const INSPECTION_SECTION = "interface-inspection.md"

/**
 * What an agent can do, which decides the sections of its prompt after the shared conduct: a base
 * agent has the shape of its kind and tier, and a role-named agent (Pi and Codex) the shape of its
 * route.
 */
export interface AgentShape {
  /** The agent edits files, so its prompt carries the rules for changing them. */
  readonly writes: boolean
  /** The agent writes or reviews code, so its prompt carries the mergeability bar and quality rules. */
  readonly judges: boolean
  /** The agent inspects renders, so its prompt carries the interface inspection rules. */
  readonly inspects: boolean
}

/**
 * The files of `specialist/` that follow the shared conduct, in prompt order, with the shapes that
 * get each. Their text is fixed in the agent, so none of it is loaded as a skill: the mergeability
 * bar and the quality rules go to the agents that write or review code, which leaves the light
 * readers (exploring, looking up, validating) without them.
 */
export const CONDITIONAL_SECTIONS: ReadonlyArray<{
  readonly file: string
  readonly applies: (shape: AgentShape) => boolean
}> = [
  { file: WRITER_SECTION, applies: ({ writes }) => writes },
  { file: MERGE_READY_SECTION, applies: ({ judges }) => judges },
  { file: CODE_QUALITY_SECTION, applies: ({ judges }) => judges },
  { file: INSPECTION_SECTION, applies: ({ inspects }) => inspects },
]

const routeShape = (route: Route): AgentShape => ({
  writes: route.mutability === "ScopedWrite",
  judges: JUDGING_ROLES.has(route.roleTask),
  inspects: route.capabilities.includes("VisualInspection"),
})

const baseShape = ({ kind, tier }: BaseAgent): AgentShape => ({
  writes: kind === "writer" || kind === "visual",
  judges: kind === "writer" || kind === "visual" || (kind === "reader" && tier !== "light"),
  inspects: kind === "visual" || kind === "inspector",
})

/** The sections `names` of a family's `folder`, each from the family or its base. */
const readSections = async (
  family: Family,
  folder: string,
  names: ReadonlyArray<string>,
): Promise<ReadonlyArray<string>> =>
  (
    await Promise.all(
      names.map((name) => readSource(instructionsFile(family, `${folder}/${name}`))),
    )
  ).map((text) => stripCitations(text).trim())

/**
 * The built-in tools of a base agent: reading and searching for all, then what its kind calls for.
 * A reader runs commands (git reads, search, and checks that write only build output, caches and
 * temporary files) and uses the web, and has no edit tool. A writer edits files and runs commands.
 * An inspector only reads and searches: it has neither an edit tool nor a shell, so a read-only
 * visual role cannot change the tree it judges. Every agent gets Skill, for the skills its work
 * enters, and an agent with Bash gets Monitor for its long commands. Every agent searches with the
 * host's Grep and Glob, and one with Bash may also use the machine's rg, fd, grep or find.
 */
const builtinsOf = (kind: AgentKind): ReadonlyArray<string> =>
  kind === "inspector"
    ? ["Read", "Skill", "Grep", "Glob"]
    : [
        "Read",
        ...(kind === "reader" ? [] : ["Write", "Edit"]),
        "Bash",
        ...(kind === "reader" ? NATIVE_WEB_TOOLS : []),
        "Skill",
        "Monitor",
        "Grep",
        "Glob",
      ]

/**
 * The line of a base agent's frontmatter that fixes its tools. Every specialist lists its `tools`
 * (an allowlist), so it carries no MCP tool it does not name: an agent with no `tools` line
 * inherits every MCP tool and connector of the session with their schemas and instructions, which
 * made a writer start at about 65k tokens of context where a reader started at about 30k (measured
 * over one day's sessions, with the same body length). Claude Code still gives a background
 * subagent `SubagentHandback` whatever `tools` says (sub-agents and tools-reference documentation).
 * A reader and a writer name only built-ins. An inspector and a visual agent also name the
 * {@link VISUAL_MCP_TOOLS} they inspect renders through and the tool loader that reaches deferred
 * MCP tools; an inspector names nothing that writes or runs commands. A project's own MCP server is
 * therefore out of a writer's reach; the root, which keeps the session's servers, uses it.
 */
const toolsLine = (kind: AgentKind): string =>
  kind === "inspector" || kind === "visual"
    ? `tools: ${[...builtinsOf(kind), MCP_LOADER, ...VISUAL_MCP_TOOLS].join(", ")}`
    : `tools: ${builtinsOf(kind).join(", ")}`

/**
 * The work each tier of each kind fits, for the description the root reads to pick a base agent. It
 * names only work its kind can do: a reader's description lists no edit.
 */
const FITS: Readonly<Record<AgentKind, Partial<Record<Tier, string>>>> = {
  reader: {
    light:
      "Use for bounded reading whose result is easy to check: finding or mapping code, a documentation lookup, a validation run, a check against stated requirements.",
    default:
      "Use for ordinary reading that needs judgment: tracing code, research across sources, a code, test or artifact review.",
    heavy:
      "Use only for reading that needs more thought: a security-relevant review or another where a miss is costly, or research or a trace with trade-offs across components.",
  },
  writer: {
    light:
      "Use for bounded work whose result is easy to check: a specified mechanical edit, a gate run, a build or an operational task.",
    default: "Use for ordinary work that needs judgment: implementation, integration, debugging.",
    heavy:
      "Use only for work that needs more thought: a design with trade-offs across components, an open-ended performance target, or a subtle cross-cutting bug.",
  },
  visual: {
    default:
      "Use for ordinary visual work: building or reshaping an interface and checking its render as you go.",
    heavy:
      "Use only for visual work that needs more thought: hard trade-offs across many screens or states.",
  },
  inspector: {
    default:
      "Use for ordinary visual review: judging a render against the request's visual and interaction criteria, with no change to the files.",
    heavy:
      "Use only for visual review that needs more thought: hard trade-offs across many screens or states.",
  },
}

/** What the agent of a kind can do, for its description. */
const KIND_CAN: Readonly<Record<AgentKind, string>> = {
  reader: "Reads, searches, runs commands and uses the web; cannot edit files.",
  writer: "Reads and edits files inside its ownership paths.",
  visual:
    "Edits files inside its ownership paths and drives a browser or the screen to inspect renders.",
  inspector:
    "Reads, searches and drives a browser or the screen to inspect renders; cannot edit files or run commands.",
}

/** What sets a tier's launch apart from the other tiers', for the description of its agents. */
const TIER_RUNS: Readonly<Record<Tier, string>> = {
  light: ", the cheaper model",
  default: "",
  heavy: " like default, at a higher effort",
}

/** What the root reads to pick a base agent: the work its tier fits, then what its kind can do. */
const describeBase = (agent: BaseAgent): string =>
  `${FITS[agent.kind][agent.tier] ?? ""} ${KIND_CAN[agent.kind]} Runs on ${agent.model}${TIER_RUNS[agent.tier]}; the brief names the role.`

/**
 * What the root reads to pick a role-named specialist: its purpose, then how it runs. `runtime` is
 * the host's trailing detail, such as the model and effort where the agent file fixes them.
 */
const describe = (route: Route, runtime: string): string =>
  `Use for ${route.agent}: ${ROLE_PURPOSES[route.roleTask]} ${route.mutability === "ReadOnly" ? "Read-only" : "Writes inside its ownership paths"}; independence ${route.independence}${runtime}.`

/**
 * An agent file's head: the generated note for `note`, then `lines`, between the frontmatter
 * fences.
 */
export const frontmatter = (note: string, lines: ReadonlyArray<string>): string =>
  ["---", `# ${note}`, ...lines, "---"].join("\n")

/** What the specialists share, read once for all of them. */
interface Shared {
  readonly conduct: ReadonlyArray<string>
  /** The text of each of {@link CONDITIONAL_SECTIONS}, by file. */
  readonly conditional: Readonly<Record<string, string>>
}

/**
 * What a host adds to the specialist prompt the hosts share: where its instructions are and how its
 * agent files look.
 */
export interface SpecialistHost {
  /** The instruction sources of the host's model family, relative to the repository root. */
  readonly instructions: string
  /** How the host's roles are told to reach an owned skill. */
  readonly skills: SkillAccess
  /** The path of a route's agent file, relative to the repository root. */
  readonly path: (route: Route) => string
  /** The head of a route's agent file, from the `source` folder of its text and its description. */
  readonly head: (route: Route, source: string, description: string) => string
  /** What the description says after the independence, for example the model; empty for none. */
  readonly runtime: (route: Route) => string
  /**
   * A section the host adds after the prompt's own, for example a note on the form of the machine;
   * none by default.
   */
  readonly appendix?: (route: Route) => string
}

/** Reads the conduct and the conditional sections of a family once, with the materiality embedded. */
const sharedOf = async (family: Family): Promise<Shared> => {
  const files = CONDITIONAL_SECTIONS.map(({ file }) => file)
  const [conduct, texts, materiality] = await Promise.all([
    readSections(family, "specialist", SPECIALIST_SECTIONS),
    readSections(family, "specialist", files),
    readSource(instructionsFile(family, MATERIALITY_PATH)).then(stripCitations),
  ])
  const embedded = await Effect.runPromise(
    Effect.forEach(files, (file, at) =>
      embedMateriality(
        texts[at] ?? "",
        materiality,
        instructionsFile(family, `specialist/${file}`),
      ),
    ),
  )
  return {
    conduct,
    conditional: Object.fromEntries(files.map((file, at) => [file, embedded[at] ?? ""])),
  }
}

/**
 * The prompt of an agent: its lead lines, the shared conduct, the conditional sections of its
 * shape, the `router` to its owned skills and the host's appendix.
 */
const promptOf = (
  lead: ReadonlyArray<string>,
  shape: AgentShape,
  router: string,
  shared: Shared,
  appendix: ReadonlyArray<string> = [],
): string =>
  [
    ...lead,
    ...shared.conduct,
    ...CONDITIONAL_SECTIONS.filter(({ applies }) => applies(shape)).map(
      ({ file }) => shared.conditional[file] ?? "",
    ),
    ...(router === "" ? [] : [router]),
    ...appendix,
  ].join("\n\n")

const specialist = (host: SpecialistHost, route: Route, shared: Shared): GeneratedFile => {
  const head = host.head(
    route,
    `${host.instructions}/specialist`,
    describe(route, host.runtime(route)),
  )
  const body = promptOf(
    [
      `You are the ${PLUGIN_NAME} ${route.agent} specialist. Independence: ${route.independence}.`,
      ROLE_PURPOSES[route.roleTask],
    ],
    routeShape(route),
    skillRouter(route.roleTask, host.skills),
    shared,
    host.appendix === undefined ? [] : [host.appendix(route)],
  )
  return { path: host.path(route), content: `${head}\n\n${body}\n` }
}

/** The family a host's instruction folder is of, which the folder's name states. */
const familyOf = (instructions: string): Family => {
  const family = FAMILIES.find((name) => name === basename(instructions))
  if (family === undefined) throw new Error(`no instruction family at ${instructions}`)
  return family
}

/**
 * One agent file for each role, built from the host's instructions: the role's purpose, the shared
 * conduct, the conditional sections its shape needs and its owned-skill router, with the
 * maintainers' notes stripped. Pi and Codex launch these role-named agents; the method of each role
 * is in the `methods` skill the router names.
 */
export const specialistFiles = async (
  host: SpecialistHost,
): Promise<ReadonlyArray<GeneratedFile>> => {
  const shared = await sharedOf(familyOf(host.instructions))
  return ROUTES.map((route) => specialist(host, route, shared))
}

/**
 * The root agent: the main thread, which dispatches every specialist. Its body is the files of
 * `root/` in order.
 */
const rootAgent = async (): Promise<GeneratedFile> => {
  const head = frontmatter(generatedNote(sourceFolder(CLAUDE_FAMILY, "root")), [
    `name: ${PLUGIN_NAME}`,
    `description: ${JSON.stringify(ROOT_DESCRIPTION)}`,
    "model: opus",
    // Claude Code ignores `effort` on the main thread (anthropics/claude-code#81677, #97829), so
    // the root's real level is the per-model `modelSettings` effortLevel that `holyagent setup`
    // writes on each run (`ROOT_EFFORTS`), read here for the model above; the field
    // documents the intent and applies where the root runs as a subagent.
    `effort: ${ROOT_EFFORTS["claude-opus-5-6"]}`,
    `disallowedTools: ${denylist(ROOT_BUILTINS)}`,
  ])
  // The history rules continue the bullet list of the version-control rules, so no blank line
  // splits it; every other section is a paragraph of its own.
  const body = (await readSections(CLAUDE_FAMILY, "root", ROOT_SECTIONS))
    .map((text, at) =>
      at === 0 ? text : `${ROOT_SECTIONS[at] === HISTORY_RULES_FILE ? "\n" : "\n\n"}${text}`,
    )
    .join("")
  return {
    path: `${ROOT_PLUGIN_DIRECTORY}/agents/${PLUGIN_NAME}.md`,
    content: `${head}\n\n${body}\n`,
  }
}

/**
 * The head of a base agent's file. It leaves `background` out: Claude Code runs an agent in the
 * background unless the launch says otherwise, and `background: true` here would overrule a launch
 * with `run_in_background: false`, which a T3 Code thread needs (`t3-code.md`).
 */
const agentHead = (agent: BaseAgent): string =>
  frontmatter(generatedNote(sourceFolder(familyOfModel(agent.model), "specialist")), [
    `name: ${agent.name}`,
    `description: ${JSON.stringify(describeBase(agent))}`,
    `model: ${agent.model}`,
    `effort: ${agent.effort}`,
    toolsLine(agent.kind),
  ])

/**
 * Where a base agent finds the platform design skill for a change that renders, for the few briefs
 * that name no design file: a visual brief names it in its criteria and the method files repeat it.
 * The light writer gets no such line, since specified mechanical work judges no design.
 */
const designSkills = ({ kind, tier }: BaseAgent): ReadonlyArray<string> => {
  if (kind === "reader" || (kind === "writer" && tier === "light")) return []
  const skills = ["web-design", "mobile-design", "desktop-design", "tui-design"]
    .map(CLAUDE_SKILLS.reference)
    .join(", ")
  return [
    `- ${kind === "inspector" ? "you judge" : "your change alters"} what an interface renders and the brief names no design file: the one skill of that platform among ${skills}`,
  ]
}

/**
 * The line that sends an agent with a shell to the library documentation reference by its path, so
 * a fact that turns up mid-work costs one read and no router.
 */
const LIBRARY_FACTS =
  "When your work turns on a library fact that may have changed, read `${CLAUDE_PLUGIN_ROOT}/skills/methods/references/library-documentation.md` before relying on it."

/**
 * The agent files of the specialists, one for each base agent. The brief names the role and the
 * method files of that role, so no agent is named after a role: a workflow that still launches an
 * old role name gets the host's own error. A body comes from the family of the model the agent runs
 * ({@link familyOfModel}).
 */
const specialistAgents = (): Promise<ReadonlyArray<GeneratedFile>> =>
  Promise.all(
    BASE_AGENTS.map(async (agent) => {
      const prompt = promptOf(
        [
          `You are the ${PLUGIN_NAME} ${agent.name} specialist. Your brief names the role and the focus of the Assignment.`,
        ],
        baseShape(agent),
        skillRouter(agent.kind, CLAUDE_SKILLS, designSkills(agent)),
        await sharedOf(familyOfModel(agent.model)),
        agent.kind === "inspector" ? [] : [LIBRARY_FACTS],
      )
      return {
        path: `${ROOT_PLUGIN_DIRECTORY}/agents/${agent.name}.md`,
        content: `${agentHead(agent)}\n\n${prompt}\n`,
      }
    }),
  )

/** The root agent and the ten base agents, below the plugin folder. */
export const agentFiles = async (): Promise<ReadonlyArray<GeneratedFile>> => [
  await rootAgent(),
  ...(await specialistAgents()),
]
