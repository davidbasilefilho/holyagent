import { Effect } from "effect"

import { type Route, ROUTES } from "../../../runtime/src/domain/route.ts"
import {
  PRECEDENCE_FILE,
  ROOT_CORE_FILES,
} from "../../../runtime/src/instructions/claude-5.5/root-core.ts"
import { roleFolder } from "../../../runtime/src/instructions/families.ts"
import { usesLibraryDocumentation } from "../../../runtime/src/instructions/library-documentation.ts"
import {
  embedMateriality,
  MATERIALITY_PATH,
  OWNED_SKILLS,
  type SkillAccess,
  SKILL_ROUTER_MARKER,
  skillRouter,
  SPECIALIST_SKILL_TIMING,
  stripCitations,
} from "../../../runtime/src/instructions/skills.ts"
import {
  PLUGIN_NAME,
  ROOT_PLUGIN_DIRECTORY,
  type GeneratedFile,
  generatedNote,
  INSTRUCTIONS_DIRECTORY,
  readSource,
} from "./files.ts"

export { PLUGIN_NAME }

const ROOT_DESCRIPTION =
  "Use as the main-thread agent: it handles small, low-risk work directly, dispatches specialists when warranted, judges results on evidence and owns version control."

/**
 * The built-in tools of Claude Code that an agent definition can grant or deny: the ones a
 * background subagent keeps (per the sub-agents documentation) plus the dispatch, ask and task
 * tools the root uses. Each agent's `disallowedTools` is this list minus what its role grants, so a
 * grant and its denial cannot drift. MCP tools are not in it: an agent without a `tools` line
 * inherits every MCP tool of the session, custom servers included, with their schemas. The
 * reviewers therefore list their `tools` instead (see {@link isReviewer}), and only they leave the
 * MCP tools out.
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
 * Claude Code's own web tools, granted only to the Search specialists: web work is delegated to
 * them, so the root and every other role keep the tools out of their context and prompt cache.
 */
export const NATIVE_WEB_TOOLS: ReadonlyArray<string> = ["WebSearch", "WebFetch"]

/**
 * The built-in tool every denylisted agent keeps: with tool search on, Claude Code loads deferred
 * MCP tools through it, so denying it would cut agents off from the MCP servers they inherit.
 */
const MCP_LOADER = "ToolSearch"

/**
 * The MCP servers a visual reviewer inspects renders through, named whole because an allowlist
 * excludes every MCP tool it does not list: T3's preview and device tools for web and mobile
 * targets, Claude's computer-use tools for a desktop GUI, and the browsers Claude drives (Claude in
 * Chrome and the desktop app's built-in browser) for a page in a real browser.
 */
const VISUAL_MCP: ReadonlyArray<string> = [
  "mcp__t3-code__*",
  "mcp__computer-use__*",
  "mcp__claude-in-chrome__*",
  "mcp__Claude_Browser__*",
]

/**
 * The reviewers that get Bash for reading (git, search and checks that write only build output,
 * caches and temporary files), so that they can search on a host that builds Grep and Glob out.
 * Reviewer.visual judges captures and live pages and has no shell.
 */
const READ_ONLY_SHELL: ReadonlySet<string> = new Set([
  "Reviewer.code",
  "Reviewer.artifact",
  "Reviewer.audit",
  "Reviewer.security",
  "Reviewer.testing",
])

const WRITING = ["Write", "Edit", "Bash"]

/**
 * How the Claude roles reach an owned skill: by its native name through the Skill tool, which the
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

/** Roles that write or review code and take the mergeability bar with them. */
const MERGE_READY: ReadonlySet<string> = new Set([
  "Worker.mechanical",
  "Worker.implementation",
  "Worker.integration",
  "Worker.debugging",
  "Worker.visual",
  "Reviewer.code",
  "Reviewer.testing",
])

/**
 * Roles that get the code quality rules: the writers and reviewers of {@link MERGE_READY}, and
 * Reviewer.artifact, which reports duplicated instructions and artifacts.
 */
const CODE_QUALITY: ReadonlySet<string> = new Set([...MERGE_READY, "Reviewer.artifact"])

/** Roles that get the writing bar, for the instruction text they write or judge. */
const WRITING_BAR: ReadonlySet<string> = new Set(["Worker.implementation", "Reviewer.artifact"])

/**
 * The bullets on hooks, signing and history rewrites, a file of `shared/` as a path relative to
 * `root/`. The root prompt embeds it after its version-control rules and the version-control
 * reminder hook adds the same sentences, so the rules have one source.
 */
export const HISTORY_RULES_FILE = "../shared/history-rules.md"

/**
 * The sections of the root prompt, as files of `root/` in prompt order. The core opens it; the
 * order is fixed here so that a file's name never decides where its text lands.
 */
export const ROOT_SECTIONS: ReadonlyArray<string> = [
  ...ROOT_CORE_FILES,
  "recover-work.md",
  "user-messages.md",
  "evidence-and-steering.md",
  "routing.md",
  "context.md",
  "workflows.md",
  "search.md",
  "assignments.md",
  "evidence-arbitration.md",
  "instruction-guidelines.md",
  "version-control.md",
  HISTORY_RULES_FILE,
  "stack-plan.md",
  "pr-text.md",
  "asking.md",
  "skills.md",
]

/**
 * The sections of the conduct every specialist shares, as files of `specialist/` in prompt order;
 * the order of precedence is the one file shared with the root core.
 */
export const SPECIALIST_SECTIONS: ReadonlyArray<string> = [
  "conduct.md",
  PRECEDENCE_FILE,
  "scope.md",
  "state-changes.md",
  "working.md",
  "report.md",
]

/**
 * The rules for changing files (ownership paths, edit tools, bugs met, the saved diff), a file of
 * `specialist/` that only the write-capable roles get, after the conduct. The read-only roles have
 * no use for them, so they stay out of those prompts.
 */
export const WRITER_SECTION = "writers.md"

/**
 * The writing bar, a file of `specialist/` that only the roles of {@link WRITING_BAR} get, after
 * the conduct.
 */
export const WRITING_BAR_SECTION = "writing-bar.md"

/** The mergeability bar, a file of `specialist/` that the roles of {@link MERGE_READY} get. */
export const MERGE_READY_SECTION = "merge-ready.md"

/**
 * The code quality rules (no duplication, performance, readability), a file of `specialist/` that
 * the roles of {@link CODE_QUALITY} get, after the mergeability bar.
 */
export const CODE_QUALITY_SECTION = "code-quality.md"

/**
 * The one source of the materiality definition, relative to the repository root: the Claude
 * family's copy of the runtime's {@link MATERIALITY_PATH}.
 */
export const MATERIALITY_FILE = `${INSTRUCTIONS_DIRECTORY}/${MATERIALITY_PATH}`

/** The interface inspection rules, a file of `specialist/` for the roles that inspect renders. */
export const INSPECTION_SECTION = "interface-inspection.md"

/**
 * The files of `specialist/` that only some roles need, in prompt order after the conduct, with the
 * roles that get each. Their text is fixed in those agents, so none of it is loaded as a skill.
 */
export const CONDITIONAL_SECTIONS: ReadonlyArray<{
  readonly file: string
  readonly applies: (route: Route) => boolean
}> = [
  { file: WRITER_SECTION, applies: (route) => route.mutability === "ScopedWrite" },
  {
    file: "library-documentation.md",
    applies: (route) => usesLibraryDocumentation(route.roleTask),
  },
  { file: WRITING_BAR_SECTION, applies: (route) => WRITING_BAR.has(route.roleTask) },
  { file: MERGE_READY_SECTION, applies: (route) => MERGE_READY.has(route.roleTask) },
  { file: CODE_QUALITY_SECTION, applies: (route) => CODE_QUALITY.has(route.roleTask) },
  {
    file: INSPECTION_SECTION,
    applies: (route) => route.capabilities.includes("VisualInspection"),
  },
]

/**
 * The role section of the visual roles that sends them to the platform design skill named in their
 * criteria, which holds the design guidance.
 */
export const DESIGN_SECTION = "design.md"

/**
 * The sections of each role, as files of {@link roleFolder} in prompt order. The first is the
 * purpose, whose first sentence describes the agent to the root.
 */
export const ROLE_SECTIONS: Readonly<Record<string, ReadonlyArray<string>>> = {
  "explorer-lookup": ["purpose.md", "method.md"],
  "explorer-map": ["purpose.md", "method.md"],
  "explorer-trace": ["purpose.md", "method.md"],
  "librarian-lookup": ["purpose.md", "method.md"],
  "librarian-research": ["purpose.md", "method.md"],
  "reviewer-artifact": ["purpose.md", "method.md", "instruction-text.md"],
  "reviewer-audit": ["purpose.md", "method.md"],
  "reviewer-code": ["purpose.md", "builtin-review.md", "range.md"],
  "reviewer-security": ["purpose.md", "builtin-review.md", "trust-boundaries.md", "findings.md"],
  "reviewer-testing": ["purpose.md", "method.md"],
  "reviewer-visual": ["purpose.md", "captures.md", DESIGN_SECTION],
  "worker-debugging": ["purpose.md", "phases.md", "escalation.md"],
  "worker-implementation": ["purpose.md", "method.md", "refactor.md", "instruction-text.md"],
  "worker-integration": ["purpose.md", "method.md"],
  "worker-mechanical": ["purpose.md", "method.md", "refactor.md"],
  "worker-operations": ["purpose.md", "method.md", "dev-server.md"],
  "worker-validation": ["purpose.md", "method.md", "baseline.md"],
  "worker-visual": ["purpose.md", "method.md", DESIGN_SECTION],
}

const readSections = async (
  directory: string,
  names: ReadonlyArray<string>,
): Promise<ReadonlyArray<string>> =>
  (await Promise.all(names.map((name) => readSource(`${directory}/${name}`)))).map((text) =>
    stripCitations(text).trim(),
  )

/**
 * Roles that start with a built-in review of Claude Code, `/code-review` and `/security-review`.
 * Both are prompt commands that only the Skill tool can run, and neither needs more: the shell
 * reads of `/security-review` run through the host's own shell, whatever tools the agent lists.
 */
const BUILTIN_REVIEW: ReadonlySet<string> = new Set(["Reviewer.code", "Reviewer.security"])

const hasRoutedSkills = (roleTask: string): boolean =>
  OWNED_SKILLS.some(({ roles }) => roles.includes(roleTask))

/**
 * The built-in tools of a specialist: reading for all, then what its capabilities call for. The
 * Search capability grants the native web tools. The reviewers of {@link READ_ONLY_SHELL} get Bash
 * without a Shell capability, since they read diffs with git and have no other search where the
 * host builds Grep and Glob out. The roles of {@link BUILTIN_REVIEW} and the roles an owned skill
 * is routed to get Skill, which loads the skills natively, and a role with Bash gets Monitor for
 * its long commands. Every role searches with the host's Grep and Glob, and one with Bash may also
 * use the machine's rg, fd, grep or find.
 */
const builtinsOf = (route: Route): ReadonlyArray<string> => {
  const shell = route.capabilities.includes("Shell") || READ_ONLY_SHELL.has(route.roleTask)
  const granted = [
    "Read",
    ...(route.capabilities.includes("Write") ? WRITING : []),
    ...(shell ? ["Bash"] : []),
    ...(route.capabilities.includes("Search") ? NATIVE_WEB_TOOLS : []),
    ...(BUILTIN_REVIEW.has(route.roleTask) || hasRoutedSkills(route.roleTask) ? ["Skill"] : []),
  ]
  const unique = [...new Set(granted)]
  return [...unique, ...(unique.includes("Bash") ? ["Monitor"] : []), "Grep", "Glob"]
}

/**
 * Whether the route's agent lists its `tools` (an allowlist) instead of denying built-ins: the
 * reviewers. An agent with no `tools` line inherits every MCP tool of the session, and a reviewer
 * that needs none must not carry their schemas (about 130k tokens each, measured). The allowlist
 * excludes every MCP tool it does not name; Claude Code still gives a background subagent
 * `SubagentHandback` whatever `tools` says (sub-agents and tools-reference documentation).
 */
const isReviewer = (route: Route): boolean => route.role === "Reviewer"

/**
 * The `tools` value of a reviewer: its built-ins, and for the visual reviewer ToolSearch with the
 * MCP servers it inspects through, since it is the only reviewer that needs MCP tools.
 */
const allowlist = (route: Route): string =>
  [
    ...builtinsOf(route),
    ...(route.roleTask === "Reviewer.visual" ? [MCP_LOADER, ...VISUAL_MCP] : []),
  ].join(", ")

/** The line of an agent's frontmatter that fixes its tools: an allowlist for reviewers. */
const toolsLine = (route: Route): string =>
  isReviewer(route)
    ? `tools: ${allowlist(route)}`
    : `disallowedTools: ${denylist(builtinsOf(route))}`

const firstSentence = (text: string): string => {
  const paragraph = text.trim().split("\n")[0] ?? ""
  return /^.*?\.(?=\s|$)/.exec(paragraph)?.[0] ?? paragraph
}

/**
 * What the root reads to pick the specialist: its purpose first, then how it runs. `runtime` is the
 * host's trailing detail, such as the model and effort where the agent file fixes them.
 */
const describe = (route: Route, role: string, runtime: string): string =>
  `Use for ${route.agent}: ${firstSentence(role)} ${route.mutability === "ReadOnly" ? "Read-only" : "Writes inside its ownership paths"}; independence ${route.independence}${runtime}.`

/**
 * An agent file's head: the generated note for `note`, then `lines`, between the frontmatter
 * fences.
 */
export const frontmatter = (note: string, lines: ReadonlyArray<string>): string =>
  ["---", `# ${note}`, ...lines, "---"].join("\n")

/** What the specialists of the roles share, read once for all of them. */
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
  /** The head of a route's agent file, from the folder `source` of its role and its description. */
  readonly head: (route: Route, source: string, description: string) => string
  /** What the description says after the independence, for example the model; empty for none. */
  readonly runtime: (route: Route) => string
  /**
   * A section the host adds after the prompt's own, for example a note on the form of the machine;
   * none by default.
   */
  readonly appendix?: (route: Route) => string
}

const specialist = async (
  host: SpecialistHost,
  route: Route,
  shared: Shared,
): Promise<GeneratedFile> => {
  const source = `${host.instructions}/${roleFolder(route.agent)}`
  const sections = ROLE_SECTIONS[route.agent] ?? []
  const [role = "", ...rest] = await readSections(source, sections)
  const head = host.head(route, source, describe(route, role, host.runtime(route)))
  const body = [
    `You are the ${PLUGIN_NAME} ${route.agent} specialist. Independence: ${route.independence}.`,
    role,
    ...rest,
    ...shared.conduct,
    ...CONDITIONAL_SECTIONS.filter(({ applies }) => applies(route)).map(
      ({ file }) => shared.conditional[file] ?? "",
    ),
    ...[skillRouter(route.roleTask, host.skills)].filter(Boolean),
    ...(host.appendix === undefined ? [] : [host.appendix(route)]),
  ].join("\n\n")
  return { path: host.path(route), content: `${head}\n\n${body}\n` }
}

/**
 * One agent file for each route, built from the host's instructions: the role sections, the shared
 * conduct and the conditional sections the role needs, with the maintainers' notes stripped. Every
 * host's specialist prompt is made here, so a change to it is made once.
 */
export const specialistFiles = async (
  host: SpecialistHost,
): Promise<ReadonlyArray<GeneratedFile>> => {
  const directory = `${host.instructions}/specialist`
  const files = CONDITIONAL_SECTIONS.map(({ file }) => file)
  const [conduct, texts, materiality] = await Promise.all([
    readSections(directory, SPECIALIST_SECTIONS),
    readSections(directory, files),
    readSource(`${host.instructions}/${MATERIALITY_PATH}`).then(stripCitations),
  ])
  const embedded = await Effect.runPromise(
    Effect.forEach(files, (file, at) =>
      embedMateriality(texts[at] ?? "", materiality, `${directory}/${file}`),
    ),
  )
  const conditional = Object.fromEntries(files.map((file, at) => [file, embedded[at] ?? ""]))
  return Promise.all(ROUTES.map((route) => specialist(host, route, { conduct, conditional })))
}

/**
 * The root agent: the main thread, which dispatches every specialist. Its body is the files of
 * `root/` in order.
 */
const rootAgent = async (): Promise<GeneratedFile> => {
  const source = `${INSTRUCTIONS_DIRECTORY}/root`
  const head = frontmatter(generatedNote(source), [
    `name: ${PLUGIN_NAME}`,
    `description: ${JSON.stringify(ROOT_DESCRIPTION)}`,
    "model: opus",
    // Claude Code ignores `effort` on the main thread (anthropics/claude-code#81677, #97829), so
    // the root's real level is the per-model `modelSettings` effortLevel that `holyagent setup`
    // writes on each run (high for Opus 5.5 and Fable 5.2, xhigh for Sonnet 5.5); the field
    // documents the intent and applies where the root runs as a subagent.
    "effort: high",
    `disallowedTools: ${denylist(ROOT_BUILTINS)}`,
  ])
  // The history rules continue the bullet list of the version-control rules, so no blank line
  // splits it; every other section is a paragraph of its own.
  const body = (await readSections(source, ROOT_SECTIONS))
    .map((text) => text.replace(SKILL_ROUTER_MARKER, skillRouter("root", CLAUDE_SKILLS)))
    .map((text, at) =>
      at === 0 ? text : `${ROOT_SECTIONS[at] === HISTORY_RULES_FILE ? "\n" : "\n\n"}${text}`,
    )
    .join("")
  return {
    path: `${ROOT_PLUGIN_DIRECTORY}/agents/${PLUGIN_NAME}.md`,
    content: `${head}\n\n${body}\n`,
  }
}

/** The specialist prompt's host for the Claude plugin. */
const CLAUDE_HOST: SpecialistHost = {
  instructions: INSTRUCTIONS_DIRECTORY,
  skills: CLAUDE_SKILLS,
  path: (route) => `${ROOT_PLUGIN_DIRECTORY}/agents/${route.agent}.md`,
  head: (route, source, description) =>
    frontmatter(generatedNote(source), [
      `name: ${route.agent}`,
      `description: ${JSON.stringify(description)}`,
      `model: ${route.model}`,
      `effort: ${route.effort}`,
      "background: true",
      toolsLine(route),
      "experimental:",
      "  cacheTtl: 1h",
    ]),
  runtime: (route) => `; ${route.model}, ${route.effort} effort`,
}

/** The root agent and one agent for each route, with paths relative to the plugin folder. */
export const agentFiles = async (): Promise<ReadonlyArray<GeneratedFile>> => [
  await rootAgent(),
  ...(await specialistFiles(CLAUDE_HOST)),
]
