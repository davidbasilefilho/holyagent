import {
  type AgentKind,
  BASE_AGENT_ALIASES,
  BASE_AGENTS,
  baseAgentNamed,
  screenAgent,
  type ScreenForm,
} from "@holyagent/core/domain/route.ts"

/** The name of a base agent's file, or of the file with the screen tools of a machine's `form`. */
export const agentName = (name: string, screen: boolean, form: ScreenForm = "normal"): string =>
  screen ? screenAgent(name, form) : name

/**
 * The names of the base agents as `@tintinweb/pi-subagents` knows them: the file name and the
 * `name:` of each agent file, which is the `subagent_type` of the package's `Agent` tool and the
 * start of a child's session name. Kept apart from the generator so the extension, which runs on
 * Node inside Pi, can import it without the build's file access.
 */
export const SPECIALIST_NAMES: ReadonlyArray<string> = BASE_AGENTS.map(({ name }) => name)

/**
 * The names of the same agents as launched for an Assignment that carries the screen capability, in
 * both forms of the machine (`default-writer-screen`, and `default-writer-headless-screen` on a
 * headless one): each has an agent file of its own, with the screen tools of the form added.
 */
export const SCREEN_SPECIALIST_NAMES: ReadonlyArray<string> = SPECIALIST_NAMES.flatMap((name) => [
  screenAgent(name, "normal"),
  screenAgent(name, "headless"),
])

/** Every agent type a launch may name: the base agents, each with and without the screen tools. */
export const AGENT_TYPES: ReadonlyArray<string> = [...SPECIALIST_NAMES, ...SCREEN_SPECIALIST_NAMES]

/**
 * The kind of the specialist an agent name stands for, which decides what its session may do;
 * undefined for a name that is no specialist's. A name from before the base agents keeps the kind
 * of its role, since a session that started under one can be resumed.
 */
export const kindOfAgent = (agent: string | undefined): AgentKind | undefined =>
  agent === undefined ? undefined : baseAgentNamed(agent)?.kind

/** An agent named after a role, as earlier versions shipped them, inside a string or alone. */
const EARLIER_AGENT = new RegExp(
  `(?<![\\w-])(?:${Object.keys(BASE_AGENT_ALIASES).join("|")})(?:-headless-screen|-screen)?(?![\\w-])`,
  "g",
)

/**
 * What replaced each agent a text names after a role, for the refusal of a launch that an earlier
 * version allowed; empty when the text names none.
 */
export const renamedAgents = (text: string): string =>
  [...new Set(text.match(EARLIER_AGENT) ?? [])]
    .map((earlier) => {
      const role = earlier.replace(/(?:-headless)?-screen$/, "")
      return ` ${earlier} is now ${BASE_AGENT_ALIASES[role]}${earlier.slice(role.length)}: agents are named by tier and kind, and the brief names the role.`
    })
    .join("")

/**
 * Whether the input of the package's `Agent` tool resumes an existing agent: its `resume` is that
 * agent's id, so a missing, non-string or blank value names none and the call is a fresh launch
 * that every launch check applies to.
 */
export const isResume = (input: Readonly<Record<string, unknown>>): boolean => {
  const { resume } = input
  return typeof resume === "string" && resume.trim() !== ""
}
