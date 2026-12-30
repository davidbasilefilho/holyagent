import {
  type AgentKind,
  agentPurpose,
  BASE_AGENTS,
  type BaseAgent,
  ROOT_EFFORTS,
  type Tier,
} from "@holyagent/core/domain/route.ts"

import type { Family } from "../../../runtime/src/instructions/families.ts"
import { instructionsFile } from "../../../runtime/src/instructions/skills.ts"
import { familyText } from "../../../runtime/src/instructions/text.ts"
import {
  CLAUDE_FAMILY,
  familyOfModel,
  PLUGIN_NAME,
  ROOT_PLUGIN_DIRECTORY,
  type GeneratedFile,
  generatedNote,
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
 * Claude Code's own web tools, for every agent but the inspectors, which judge a render: an agent
 * that lacks them tries them anyway, or goes on from memory, when a fact it needs is one search
 * away.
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
 * The built-in tools of the root: dispatch, ask, tasks (TaskStop stops a running agent or workflow
 * when new information conflicts with it), reading, searching with Grep and Glob, ordinary file
 * edits and the web.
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
  ...NATIVE_WEB_TOOLS,
]

/** The `disallowedTools` value of an agent that is granted `granted`: every built-in tool left over. */
const denylist = (granted: ReadonlyArray<string>): string =>
  BUILTIN_TOOLS.filter((tool) => tool !== MCP_LOADER && !granted.includes(tool)).join(", ")

/**
 * The built-in tools of a base agent: reading and searching for all, then what its kind calls for.
 * A reader runs commands (git reads, search, and checks that write only build output, caches and
 * temporary files) and has no edit tool. A writer edits files and runs commands. Both use the web.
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
        ...NATIVE_WEB_TOOLS,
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

/**
 * What the root reads to pick a base agent: the work its tier fits, what its kind can do and how it
 * `runs`, where the agent file fixes that.
 */
const describe = (agent: BaseAgent, runs: string): string =>
  `${agentPurpose(agent)} ${KIND_CAN[agent.kind]} ${runs === "" ? "The" : `${runs}; the`} brief names the role.`

/**
 * An agent file's head: the generated note for `note`, then `lines`, between the frontmatter
 * fences.
 */
export const frontmatter = (note: string, lines: ReadonlyArray<string>): string =>
  ["---", `# ${note}`, ...lines, "---"].join("\n")

/**
 * What a host adds to the specialist prompt the hosts share: whose text its agents read and how its
 * agent files look.
 */
export interface SpecialistHost {
  /** The model family whose instructions an agent gets. */
  readonly family: (agent: BaseAgent) => Family
  /** The path of an agent's file, relative to the repository root. */
  readonly path: (agent: BaseAgent) => string
  /** The head of an agent's file, from the `source` file of its text and its description. */
  readonly head: (agent: BaseAgent, source: string, description: string) => string
  /** What the description says of the model, where the agent file fixes it; nothing by default. */
  readonly runs?: (agent: BaseAgent) => string
  /** What the host adds after the text, for example its list of skills; nothing by default. */
  readonly appendix?: (agent: BaseAgent) => ReadonlyArray<string>
}

/** The file that holds the text of every specialist. */
const SPECIALIST_FILE = "specialist.md"

/** The file with what a review needs, for the agents that only read. */
const REVIEWING_FILE = "reviewing.md"

/**
 * One agent file for each base agent, on every host: the specialist text and what the host adds.
 * The brief names the role, so no agent is named after one: a launch under an old role name gets
 * the host's own refusal.
 */
export const specialistFiles = (host: SpecialistHost): ReadonlyArray<GeneratedFile> =>
  BASE_AGENTS.map((agent) => {
    const family = host.family(agent)
    const head = host.head(
      agent,
      instructionsFile(family, SPECIALIST_FILE),
      describe(agent, host.runs?.(agent) ?? ""),
    )
    const reviews = agent.kind === "reader" || agent.kind === "inspector"
    const body = [
      familyText(family, SPECIALIST_FILE),
      ...(reviews ? [familyText(family, REVIEWING_FILE)] : []),
      ...(host.appendix?.(agent) ?? []),
    ]
    return { path: host.path(agent), content: `${head}\n\n${body.join("\n\n")}\n` }
  })

/** The root agent: the main thread, which dispatches every specialist. */
const rootAgent = (): GeneratedFile => {
  const head = frontmatter(generatedNote(instructionsFile(CLAUDE_FAMILY, "root.md")), [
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
  return {
    path: `${ROOT_PLUGIN_DIRECTORY}/agents/${PLUGIN_NAME}.md`,
    content: `${head}\n\n${familyText(CLAUDE_FAMILY, "root.md")}\n`,
  }
}

/**
 * The plugin's base agents, each with the text of the family of the model it runs. The head leaves
 * `background` out: Claude Code runs an agent in the background unless the launch says otherwise,
 * and `background: true` here would overrule a launch with `run_in_background: false`, which a T3
 * Code thread needs (`t3-code.md`).
 */
const CLAUDE_HOST: SpecialistHost = {
  family: ({ model }) => familyOfModel(model),
  path: ({ name }) => `${ROOT_PLUGIN_DIRECTORY}/agents/${name}.md`,
  head: (agent, source, description) =>
    frontmatter(generatedNote(source), [
      `name: ${agent.name}`,
      `description: ${JSON.stringify(description)}`,
      `model: ${agent.model}`,
      `effort: ${agent.effort}`,
      toolsLine(agent.kind),
    ]),
  runs: ({ model, tier }) => `Runs on ${model}${TIER_RUNS[tier]}`,
}

/** The root agent and the ten base agents, below the plugin folder. */
export const agentFiles = (): ReadonlyArray<GeneratedFile> => [
  rootAgent(),
  ...specialistFiles(CLAUDE_HOST),
]
